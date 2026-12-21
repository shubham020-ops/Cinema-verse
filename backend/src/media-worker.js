import Redis from 'ioredis'
import { UnrecoverableError, Worker } from 'bullmq'
import { loadMediaConfig } from './config/mediaRuntime.js'
import { createPrismaClient } from './db/prismaClient.js'
import { transcodeHls } from './services/hlsTranscode.service.js'
import { startWorkerHealth } from './workerHealth.js'

const config = loadMediaConfig()
const prisma = createPrismaClient()
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false })
const worker = new Worker('media-processing', async (job) => {
  const record = await prisma.mediaProcessingJob.findUnique({ where: { id: job.data.processingJobId }, include: { source: true } })
  if (!record) throw new UnrecoverableError('Processing job not found')
  if (record.status === 'completed') return { output: record.outputReference }
  const source = record.source
  if (source.rightsStatus !== 'approved' || !source.processingAllowed || !source.verifiedAt || !source.licenseName) {
    await prisma.mediaProcessingJob.update({ where: { id: record.id }, data: { status: 'failed', errorSummary: 'Processing permission has not been recorded.' } })
    throw new UnrecoverableError('Processing permission has not been recorded')
  }
  await prisma.mediaProcessingJob.update({ where: { id: record.id }, data: { status: 'running', errorSummary: null } })
  try {
    const result = await transcodeHls(source.sourceReference, config.MEDIA_OUTPUT_DIR)
    await prisma.mediaProcessingJob.update({ where: { id: record.id }, data: { status: 'completed', outputReference: result.master } })
    return { output: result.master }
  } catch {
    const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts || 1)
    await prisma.mediaProcessingJob.update({ where: { id: record.id }, data: {
      status: finalAttempt ? 'failed' : 'queued',
      errorSummary: 'Media processing failed. Check the source, FFmpeg availability and output storage.',
    } })
    throw new Error('Media processing failed')
  }
}, { connection, concurrency: 1, lockDuration: 120000 })

const health = startWorkerHealth({ port: 3002, prisma, redis: connection, isRunning: () => worker.isRunning() })

worker.on('failed', (job) => console.error('Media job failed', job?.id))
worker.on('error', () => console.error('Media worker connection failed'))
let closing = false
async function close() {
  if (closing) return
  closing = true
  health.close()
  const jobs = await Promise.allSettled([worker.close()])
  const resources = await Promise.allSettled([connection.quit(), prisma.$disconnect()])
  const failed = [...jobs, ...resources].some((result) => result.status === 'rejected')
  process.exit(failed ? 1 : 0)
}
process.once('SIGINT', close)
process.once('SIGTERM', close)
