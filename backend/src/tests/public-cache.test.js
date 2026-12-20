import express from 'express'
import supertest from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { publicResponseCache } from '../middleware/cache.js'

describe('public response cache', () => {
  it('coalesces concurrent misses for the same URL', async () => {
    const values = new Map()
    const redis = { status: 'ready', get: vi.fn(async (key) => values.get(key)),
      set: vi.fn(async (key, value) => { values.set(key, value) }) }
    const handler = vi.fn(async (_req, res) => {
      await new Promise((resolve) => setTimeout(resolve, 30))
      res.json({ success: true, data: ['catalog'] })
    })
    const app = express()
    app.get('/catalog', publicResponseCache({ redis }), handler)
    const responses = await Promise.all(Array.from({ length: 25 }, () => supertest(app).get('/catalog')))
    expect(handler).toHaveBeenCalledOnce()
    expect(responses.every((response) => response.status === 200 && response.body.success)).toBe(true)
    expect(responses.some((response) => response.headers['x-cache'] === 'COALESCED')).toBe(true)
  })

  it('releases waiting requests after an unsuccessful response', async () => {
    const redis = { status: 'ready', get: async () => null, set: async () => {} }
    const app = express()
    app.get('/catalog', publicResponseCache({ redis }), (_req, res) => res.status(503).json({ success: false }))
    const responses = await Promise.all(Array.from({ length: 5 }, () => supertest(app).get('/catalog')))
    expect(responses.every((response) => response.status === 503)).toBe(true)
  })
})
