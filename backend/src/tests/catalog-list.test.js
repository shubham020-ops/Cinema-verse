import { describe, expect, it, vi } from 'vitest'
import express from 'express'
import supertest from 'supertest'
import { createCatalogRouter } from '../routes/catalog.routes.js'
import { CatalogService } from '../services/catalog.service.js'

describe('local catalog lists', () => {
  it('includes both media types in title lists and keeps movie lists restricted', async () => {
    const findMany = vi.fn(async () => [])
    const prisma = {
      movie: { findMany, count: vi.fn(async () => 0) },
      $transaction: async (operations) => Promise.all(operations),
    }
    const catalog = new CatalogService({ prisma })
    const next = (_req, _res, callback) => callback()
    const app = express()
    app.use(createCatalogRouter({
      catalog, prisma, cache: next, rate: { search: next, playback: next },
      authMiddleware: { optional: next, required: next },
    }))
    await supertest(app).get('/titles?page=2&limit=5').expect(200)
    expect(findMany.mock.calls.at(-1)[0]).toMatchObject({ where: { status: 'PUBLISHED' }, skip: 5, take: 5 })
    expect(findMany.mock.calls.at(-1)[0].where).not.toHaveProperty('type')
    await supertest(app).get('/movies').expect(200)
    expect(findMany.mock.calls.at(-1)[0].where.type).toBe('MOVIE')
    await supertest(app).get('/titles?type=series').expect(200)
    expect(findMany.mock.calls.at(-1)[0].where.type).toBe('SERIES')
  })
})
