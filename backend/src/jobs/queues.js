import Redis from 'ioredis'
import { Queue } from 'bullmq'

export const queueNames = [
  'tmdb-imports', 'tmdb-refresh', 'emails', 'notifications', 'cleanup', 'history-maintenance',
]

export function createQueues(redisUrl = process.env.REDIS_URL) {
  if (!redisUrl) throw new Error('REDIS_URL is required for BullMQ')
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: false })
  const defaults = {
    attempts: 4,
    backoff: { type: 'exponential', delay: 1000, jitter: 0.35 },
    removeOnComplete: { count: 1000, age: 24 * 60 * 60 },
    removeOnFail: { count: 5000, age: 7 * 24 * 60 * 60 },
  }
  const queues = Object.fromEntries(queueNames.map((name) => [name, new Queue(name, { connection, defaultJobOptions: defaults })]))
  return {
    ...queues,
    connection,
    async close() {
      await Promise.all(Object.values(queues).map((queue) => queue.close()))
      await connection.quit()
    },
  }
}

export async function scheduleMaintenanceJobs(queues) {
  await Promise.all([
    queues.cleanup.add('cleanup', {}, { jobId: 'cineverse-cleanup-daily', repeat: { pattern: '17 3 * * *' } }),
    queues['history-maintenance'].add('history-maintenance', {}, { jobId: 'cineverse-history-retention-daily', repeat: { pattern: '43 3 * * *' } }),
    queues.emails.add('refresh-email-delivery', {}, { jobId: 'cineverse-email-status', repeat: { every: 15 * 60_000 } }),
    queues.emails.add('engagement-digest', {}, { jobId: 'cineverse-collection-digest', repeat: { pattern: '0 9 * * *', tz: 'UTC' } }),
  ])
}
