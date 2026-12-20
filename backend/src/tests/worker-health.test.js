import { once } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { checkDependencies } from '../readiness.js'
import { startWorkerHealth } from '../workerHealth.js'

describe('worker readiness', () => {
  it('reports dependency failures independently', async () => {
    const prisma = { $queryRaw: vi.fn(async () => 1) }
    const redis = { ping: vi.fn(async () => { throw new Error('unavailable') }) }
    await expect(checkDependencies(prisma, redis)).resolves.toEqual({ database: true, redis: false })
  })

  it('returns unavailable when the worker is stopped', async () => {
    const server = startWorkerHealth({ port: 0, prisma: { $queryRaw: async () => 1 },
      redis: { ping: async () => 'PONG' }, isRunning: () => false })
    await once(server, 'listening')
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/ready')
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ status: 'not_ready' })
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })
})
