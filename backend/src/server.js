import 'dotenv/config'
import { createApp } from './app.js'
import { loadConfig } from './config/env.js'
import { logger } from './config/logger.js'
import { prisma } from './db/prisma.js'
import { redis } from './db/redis.js'
import { scheduleMaintenanceJobs } from './jobs/queues.js'

const config = loadConfig()
let app
let server
let stopping = false

async function shutdown(signal, exitCode = 0) {
  if (stopping) return
  stopping = true
  logger.info({ signal }, 'Graceful shutdown started')
  const timer = setTimeout(() => process.exit(1), 15_000)
  timer.unref()
  if (server) await new Promise((resolve) => server.close(resolve))
  await prisma.$disconnect().catch((error) => logger.error({ err: error }, 'Database disconnect failed'))
  await redis.quit().catch(() => redis.disconnect())
  await app?.locals.queues?.close().catch((error) => logger.error({ err: error }, 'Queue disconnect failed'))
  clearTimeout(timer)
  process.exit(exitCode)
}

try {
  await redis.connect()
  await redis.ping()
  await prisma.$connect()
  await prisma.$queryRaw`SELECT 1`
  app = createApp({ config })
  await scheduleMaintenanceJobs(app.locals.queues)
  server = app.listen(config.PORT, '0.0.0.0', () => logger.info({ port: config.PORT }, 'Cineverse API listening'))
  server.requestTimeout = 30_000
  server.headersTimeout = 10_000
  server.keepAliveTimeout = 5_000
  server.maxRequestsPerSocket = 1000
  server.on('error', (error) => {
    logger.fatal({ err: error }, 'HTTP server error')
    void shutdown('HTTP server error', 1)
  })
  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
} catch (error) {
  logger.fatal({ err: error }, 'Backend failed to start. Check environment variables and required services.')
  await prisma.$disconnect().catch(() => {})
  await redis.quit().catch(() => redis.disconnect())
  process.exitCode = 1
}
