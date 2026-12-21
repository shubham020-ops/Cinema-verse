import 'dotenv/config'
import Redis from 'ioredis'
import { Queue, UnrecoverableError, Worker } from 'bullmq'
import { loadConfig } from './config/env.js'
import { logger } from './config/logger.js'
import { prisma } from './db/prisma.js'
import { redis } from './db/redis.js'
import { createTMDBClient } from './services/tmdb.client.js'
import { AdminCatalogService } from './services/adminCatalog.service.js'
import { createEmailSender } from './services/email.service.js'
import { createResendClient } from './services/resendEmail.service.js'
import { queueCollectionDigests, refreshEmailDeliveries } from './services/emailDelivery.service.js'
import { queueNames } from './jobs/queues.js'
import { startWorkerHealth } from './workerHealth.js'

const config = loadConfig()
const tmdb = createTMDBClient(config)
const emailSender = createEmailSender(config)
const resend = config.RESEND_API_KEY ? createResendClient(config) : null
const emailConnection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false })
const emailQueue = new Queue('emails', { connection: emailConnection })
const service = new AdminCatalogService({ prisma, redis, tmdb, config, logger })
const workers = []
let stopping = false
let health

function withTimeout(task, timeoutMs, label) {
  let timer
  return Promise.race([
    task,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} exceeded ${timeoutMs} ms`)), timeoutMs)
      timer.unref()
    }),
  ]).finally(() => clearTimeout(timer))
}

async function processJob(name, job) {
  logger.info({ queue: name, jobId: job.id, jobName: job.name, attempt: job.attemptsMade + 1 }, 'Background job started')
  if (name === 'tmdb-imports') {
    try {
      return await withTimeout(service.importJob(job.data.importJobId, job.data.tmdbId, job.data.mediaType), 120_000, 'TMDB import')
    } catch (error) {
      if (['TMDB_NOT_FOUND', 'TMDB_DUPLICATE', 'P2002', 'IMPORT_JOB_INVALID'].includes(error.code)) {
        throw new UnrecoverableError(`TMDB import cannot be retried: ${error.code}`)
      }
      throw error
    }
  }
  if (name === 'tmdb-refresh') {
    const title = await service.previewTMDB(job.data.tmdbId, job.data.mediaType)
    return withTimeout(service.save(title, { id: job.data.movieId, requestId: `refresh-${job.id}` }), 120_000, 'TMDB refresh')
  }
  if (name === 'emails') {
    if (job.name === 'refresh-email-delivery') return refreshEmailDeliveries(prisma, resend)
    if (job.name === 'engagement-digest') return queueCollectionDigests(prisma, emailQueue, job.processedOn || Date.now())
    if (job.data.type === 'update') {
      const user = await prisma.user.findUnique({ where: { id: job.data.userId }, select: { status: true, profile: true, email: true } })
      if (user?.status !== 'ACTIVE' || user.profile?.viewingPreferences?.notifications !== true) return { skipped: true }
      job.data.to = user.email
    }
    const jobKey = 'cineverse-' + job.id
    const tracked = Boolean(resend && ['welcome', 'update'].includes(job.data.type))
    try {
      const result = await withTimeout(emailSender(job.data, { jobKey }), 15_000, 'Email delivery')
      if (tracked && result?.provider === 'resend') {
        await prisma.emailDelivery.upsert({
          where: { jobKey }, create: { jobKey, providerId: result.id, kind: job.data.type, status: 'sent' },
          update: { providerId: result.id, status: 'sent' },
        })
      }
      return result
    } catch (error) {
      const finalAttempt = error.permanent || job.attemptsMade + 1 >= (job.opts.attempts || 1)
      if (tracked && finalAttempt) {
        await prisma.emailDelivery.upsert({
          where: { jobKey }, create: { jobKey, kind: job.data.type, status: 'failed' }, update: { status: 'failed' },
        })
      }
      if (error.permanent) throw new UnrecoverableError('Email provider rejected the request')
      throw error
    }
  }
  if (name === 'notifications') {
    const data = job.data
    if (!data.userId || !data.title || !data.message) throw new Error('Notification job payload is incomplete')
    return prisma.notification.upsert({
      where: { sourceJobId: String(job.id) }, update: {},
      create: { sourceJobId: String(job.id), userId: data.userId, title: String(data.title).slice(0, 180), message: String(data.message).slice(0, 1000), category: String(data.category || 'GENERAL').slice(0, 40), link: data.link ? String(data.link).slice(0, 500) : null },
    })
  }
  if (name === 'cleanup') {
    const expired = new Date()
    const older = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const [sessions, securityTokens, imports] = await Promise.all([
      prisma.userSession.deleteMany({ where: { OR: [{ expiresAt: { lt: expired } }, { revokedAt: { lt: older } }] } }),
      prisma.securityToken.deleteMany({ where: { OR: [{ expiresAt: { lt: expired } }, { usedAt: { not: null } }] } }),
      prisma.tMDBImportJob.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) }, status: { in: ['COMPLETED', 'FAILED'] } } }),
    ])
    return { sessions: sessions.count, securityTokens: securityTokens.count, importJobs: imports.count }
  }
  if (name === 'history-maintenance') {
    if (!config.WATCH_HISTORY_RETENTION_DAYS) return { deleted: 0, retention: 'disabled' }
    const cutoff = new Date(Date.now() - config.WATCH_HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000)
    const result = await prisma.watchHistory.deleteMany({ where: { completed: true, lastWatchedAt: { lt: cutoff } } })
    return { deleted: result.count, cutoff }
  }
  throw new Error('Unknown background queue')
}

async function shutdown(signal) {
  if (stopping) return
  stopping = true
  health?.close()
  logger.info({ signal }, 'Worker shutdown started')
  const timer = setTimeout(() => process.exit(1), 15_000)
  timer.unref()
  const results = await Promise.allSettled(workers.map((worker) => worker.close()))
  const queue = await Promise.allSettled([emailQueue.close()])
  const resources = await Promise.allSettled([
    emailConnection.quit(), prisma.$disconnect(), redis.quit(),
  ])
  const failed = [...results, ...queue, ...resources].some((result) => result.status === 'rejected')
  clearTimeout(timer)
  process.exit(failed ? 1 : 0)
}

try {
  await prisma.$connect()
  await redis.connect()
  await Promise.all(queueNames.map(async (name) => {
    const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false })
    const concurrency = name === 'tmdb-imports' || name === 'tmdb-refresh' ? config.TMDB_CONCURRENCY : name === 'emails' ? 3 : 5
    const worker = new Worker(name, (job) => processJob(name, job), { connection, concurrency, lockDuration: 150_000, maxStalledCount: 1 })
    worker.on('completed', (job) => logger.info({ queue: name, jobId: job.id }, 'Background job completed'))
    worker.on('failed', (job, error) => logger.error({ queue: name, jobId: job?.id, err: error }, 'Background job failed'))
    worker.on('error', (error) => logger.error({ queue: name, err: error }, 'Worker connection error'))
    workers.push(worker)
  }))
  health = startWorkerHealth({ port: 3003, prisma, redis, isRunning: () => workers.length > 0 && workers.every((worker) => worker.isRunning()) })
  logger.info({ queues: queueNames }, 'Cineverse background workers are running')
  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
} catch (error) {
  logger.fatal({ err: error }, 'Background workers failed to start')
  await Promise.all(workers.map((worker) => worker.close().catch(() => {})))
  await prisma.$disconnect().catch(() => {})
  process.exitCode = 1
}
