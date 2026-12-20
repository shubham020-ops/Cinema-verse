import { readFile } from 'node:fs/promises'
import path from 'node:path'
import Redis from 'ioredis'
import { Queue } from 'bullmq'
import { z } from 'zod'
import { loadMediaConfig } from './config/mediaRuntime.js'
import { createContentDiscovery } from './services/contentDiscovery.service.js'

const [command, first, second] = process.argv.slice(2)
const sourceSchema = z.object({
  movieId: z.string().uuid().optional(),
  provider: z.string().min(1).max(60),
  externalId: z.string().min(1).max(240),
  originalUrl: z.string().url().optional(),
  sourceReference: z.string().min(1),
  mediaType: z.enum(['movie', 'episode', 'short', 'documentary', 'animation']),
  licenseName: z.string().min(1).max(240),
  attribution: z.string().optional(),
  rightsStatus: z.enum(['pending', 'approved']).default('pending'),
  processingAllowed: z.boolean().default(false),
  redistributionAllowed: z.boolean().default(false),
  verifiedAt: z.coerce.date().optional(),
})

let connection
let queue
let prisma
try {
  if (['register', 'queue', 'status', 'publish'].includes(command)) {
    const { createPrismaClient } = await import('./db/prismaClient.js')
    prisma = createPrismaClient()
  }
  if (command === 'discover') {
    const result = await createContentDiscovery().provider(first).search(second || '')
    console.log(JSON.stringify(result, null, 2))
  } else if (command === 'register') {
    const input = sourceSchema.parse(JSON.parse(await readFile(first, 'utf8')))
    if (input.rightsStatus === 'approved' && (!input.processingAllowed || !input.verifiedAt)) {
      throw new Error('Approved sources require a recorded verification date and processing permission')
    }
    const source = await prisma.contentSource.create({ data: { ...input, sourceReference: path.resolve(input.sourceReference) } })
    console.log('Registered source', source.id)
  } else if (command === 'queue') {
    const source = await prisma.contentSource.findUnique({ where: { id: z.string().uuid().parse(first) } })
    if (!source || source.rightsStatus !== 'approved' || !source.processingAllowed || !source.verifiedAt) {
      throw new Error('A verified, approved source is required')
    }
    const config = loadMediaConfig()
    connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false })
    queue = new Queue('media-processing', { connection })
    const record = await prisma.mediaProcessingJob.create({ data: { sourceId: source.id } })
    try {
      await queue.add('transcode-hls', { processingJobId: record.id }, {
        jobId: record.id, attempts: 2, backoff: { type: 'exponential', delay: 30000 },
        removeOnComplete: { count: 1000 }, removeOnFail: { count: 5000 },
      })
    } catch {
      await prisma.mediaProcessingJob.update({ where: { id: record.id }, data: { status: 'failed', errorSummary: 'Could not enqueue processing job.' } })
      throw new Error('Could not enqueue processing job')
    }
    console.log('Queued media job', record.id)
  } else if (command === 'status') {
    const record = await prisma.mediaProcessingJob.findUnique({
      where: { id: z.string().uuid().parse(first) },
      select: { id: true, status: true, outputReference: true, publishedUrl: true, errorSummary: true, updatedAt: true },
    })
    console.log(JSON.stringify(record, null, 2))
  } else if (command === 'publish') {
    const record = await prisma.mediaProcessingJob.findUnique({
      where: { id: z.string().uuid().parse(first) }, include: { source: true },
    })
    if (!record || record.status !== 'completed' || !record.outputReference || record.publishedUrl) {
      throw new Error('An unpublished completed job is required')
    }
    if (record.source.rightsStatus !== 'approved' || !record.source.redistributionAllowed || !record.source.verifiedAt) {
      throw new Error('Recorded redistribution permission is required')
    }
    const { publishHls } = await import('./services/mediaPublication.service.js')
    const result = await publishHls({ master: record.outputReference, config: loadMediaConfig() })
    const updated = await prisma.mediaProcessingJob.updateMany({ where: { id: record.id, publishedUrl: null }, data: {
      publishedUrl: result.url, publishedPrefix: result.prefix, publishedAt: new Date(),
    } })
    if (!updated.count) throw new Error('This job was already published; review the additional uploaded objects')
    console.log('Published media job', record.id, result.url)
  } else {
    throw new Error('Use discover <provider> <query>, register <json-file>, queue <source-id>, status <job-id>, or publish <job-id>')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await queue?.close()
  await connection?.quit()
  await prisma?.$disconnect()
}
