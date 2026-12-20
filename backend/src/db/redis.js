import 'dotenv/config'
import Redis from 'ioredis'

export function createRedis(url = process.env.REDIS_URL, options = {}) {
  if (!url) throw new Error('REDIS_URL is required')
  const redis = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    connectTimeout: 5000,
    ...options,
  })
  redis.on('error', (error) => {
    if (process.env.NODE_ENV !== 'test') console.error(`Redis connection error: ${error.code || error.message}`)
  })
  return redis
}

export const redis = createRedis()
