import { Router } from 'express'
import { success } from '../http/response.js'
import { checkDependencies } from '../readiness.js'

export function createHealthRouter({ prisma, redis, logger }) {
  const router = Router()
  router.get('/health', (_req, res) => success(res, { status: 'ok' }, 'Cineverse API is running.'))
  router.get('/health/ready', async (_req, res) => {
    const dependencies = await checkDependencies(prisma, redis)
    const ready = Object.values(dependencies).every(Boolean)
    if (!ready) logger.warn({ dependencies }, 'Readiness check failed')
    return res.status(ready ? 200 : 503).json({ success: ready, data: { status: ready ? 'ready' : 'not_ready', dependencies }, message: ready ? 'Service is ready.' : 'A required service is unavailable.' })
  })
  return router
}
