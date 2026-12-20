import process from 'node:process'
import { randomInt, randomUUID } from 'node:crypto'
import { PrismaPg } from '@prisma/adapter-pg'
import { Queue, QueueEvents, Worker } from 'bullmq'
import express from 'express'
import Redis from 'ioredis'
import supertest from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '../generated/prisma/client.js'
import { AdminCatalogService } from '../services/adminCatalog.service.js'
import { HomepageService } from '../services/homepage.service.js'
import { TMDBError } from '../services/tmdb.client.js'
import { createAdminRouter } from '../routes/admin.routes.js'
import { createHomeRouter } from '../routes/home.routes.js'
import { errorHandler } from '../http/errorHandler.js'

// Explicitly opt in with disposable databases; this suite never deletes records.
const databaseUrl = process.env.CINEVERSE_IMPORT_TEST_DATABASE_URL
const redisUrl = process.env.CINEVERSE_IMPORT_TEST_REDIS_URL

describe.skipIf(!databaseUrl || !redisUrl)('TMDB import with PostgreSQL and BullMQ', () => {
  const queueName = `tmdb-import-test-${randomUUID()}`
  const tmdbId = randomInt(1_000_000_000, 1_100_000_000)
  const missingId = tmdbId + 1
  let prisma, connection, queue, events, worker, service, app, categoryIds

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) })
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null })
    queue = new Queue(queueName, { connection })
    events = new QueueEvents(queueName, { connection })
    await Promise.all([prisma.$connect(), queue.waitUntilReady(), events.waitUntilReady()])
    categoryIds = (await prisma.genre.findMany({ where: { slug: { in: ['action', 'adventure'] } }, select: { id: true } })).map(({ id }) => id)
    if (categoryIds.length !== 2) throw new Error('Apply the homepage categories migration to the disposable test database.')
    const tmdb = { series: async (id) => ({ id, name: `Series verification ${id}`, overview: 'A series.', genres: [{ name: 'Drama' }], seasons: [] }), movie: async (id) => {
      if (id === missingId) throw new TMDBError('The requested TMDB resource was not found.', { status: 404, code: 'TMDB_NOT_FOUND' })
      return { id, title: `Import verification ${id}`, overview: 'Test synopsis.', genres: [{ name: 'Drama' }] }
    } }
    service = new AdminCatalogService({ prisma, tmdb, queues: { 'tmdb-imports': queue }, config: { TMDB_IMAGE_BASE_URL: 'https://image.tmdb.org/t/p' } })
    const allow = (_req, _res, next) => next()
    app = express()
    app.use(express.json())
    app.use('/api/v1', createHomeRouter({
      prisma, redis: connection, config: { JWT_REFRESH_SECRET: 'test-only-key' },
      authMiddleware: { optional: allow, required: (_req, res) => res.sendStatus(401) }, activityRate: allow,
    }))
    app.use('/api/v1/admin', createAdminRouter({
      prisma, adminCatalog: service,
      authMiddleware: { requireRole: () => (req, _res, next) => { req.user = { id: randomUUID() }; next() } },
      rate: { admin: allow, search: allow, import: allow }, config: {},
    }))
    app.use(errorHandler({ error() {} }))
  })

  async function startWorker() {
    if (!worker) {
      worker = new Worker(queueName, (job) => service.importJob(job.data.importJobId, job.data.tmdbId, job.data.mediaType), { connection })
      await worker.waitUntilReady()
    }
  }

  afterAll(async () => {
    await worker?.close()
    await events?.close()
    await queue?.close()
    await connection?.quit()
    await prisma?.$disconnect()
  })

  it('queues once, persists the title and history, and rejects a duplicate', async () => {
    const response = await supertest(app).post('/api/v1/admin/movies/import').send({ tmdbId, mediaType: 'movie', categoryIds }).expect(202)
    const job = response.body.data
    const repeated = await supertest(app).post('/api/v1/admin/movies/import').send({ tmdbId, mediaType: 'movie', categoryIds }).expect(202)
    expect(repeated.body.data.id).toBe(job.id)
    const queued = await queue.getJob(job.id)
    expect(queued).toBeTruthy()
    await startWorker()
    const result = await queued.waitUntilFinished(events, 15000)
    const movie = await prisma.movie.findUnique({ where: { tmdbId } })
    const completed = await prisma.tMDBImportJob.findUnique({ where: { id: job.id } })
    expect(result.id).toBe(movie.id)
    expect(completed).toMatchObject({ status: 'COMPLETED', movieId: movie.id })
    expect((await prisma.movieCategory.findMany({ where: { movieId: movie.id } })).map(({ genreId }) => genreId).sort()).toEqual([...categoryIds].sort())
    expect((await prisma.movieGenre.findMany({ where: { movieId: movie.id }, include: { genre: true } })).map(({ genre }) => genre.name)).toEqual(['Drama'])
    expect(await prisma.tMDBSyncHistory.count({ where: { tmdbId, movieId: movie.id, action: 'IMPORT' } })).toBe(1)
    const duplicate = await supertest(app).post('/api/v1/admin/movies/import').send({ tmdbId, mediaType: 'movie', categoryIds }).expect(409)
    expect(duplicate.body.code).toBe('TMDB_DUPLICATE')
    expect(await prisma.movie.count({ where: { tmdbId } })).toBe(1)
  })

  it('records a worker failure without creating a title', async () => {
    await startWorker()
    const job = await service.queueImport(missingId, 'movie', null)
    const queued = await queue.getJob(job.id)
    await expect(queued.waitUntilFinished(events, 15000)).rejects.toThrow('not found')
    expect(await prisma.tMDBImportJob.findUnique({ where: { id: job.id } })).toMatchObject({ status: 'FAILED', errorCode: 'TMDB_NOT_FOUND' })
    expect(await prisma.movie.count({ where: { tmdbId: missingId } })).toBe(0)
  })

  it('persists selected TV categories separately and exposes only those categories on home', async () => {
    const tvId = tmdbId + 2
    const selected = [categoryIds[0]]
    await supertest(app).post('/api/v1/admin/movies/import')
      .send({ tmdbId: tvId, mediaType: 'tv', categoryIds: [randomUUID()] }).expect(422)
    const response = await supertest(app).post('/api/v1/admin/movies/import')
      .send({ tmdbId: tvId, mediaType: 'tv', categoryIds: selected }).expect(202)
    const queued = await queue.getJob(response.body.data.id)
    const result = await queued.waitUntilFinished(events, 15000)
    const movie = await prisma.movie.findUnique({ where: { id: result.id } })
    expect(movie.type).toBe('SERIES')
    expect((await prisma.movieCategory.findMany({ where: { movieId: movie.id } })).map(({ genreId }) => genreId)).toEqual(selected)
    expect((await prisma.movieGenre.findMany({ where: { movieId: movie.id }, include: { genre: true } })).map(({ genre }) => genre.name)).toEqual(['Drama'])
    const home = new HomepageService({ prisma, redis: connection, config: { JWT_REFRESH_SECRET: 'test-only-key' } })
    const responseHome = await home.get()
    const category = await prisma.genre.findUnique({ where: { id: selected[0] } })
    expect(responseHome.sections.find(({ id }) => id === `category-${category.slug}`).items.map(({ id }) => id)).toContain(movie.id)
    expect(responseHome.sections.find(({ id }) => id === 'category-drama')?.items.map(({ id }) => id) || []).not.toContain(movie.id)
  })

  it('deduplicates activity and ranks playable titles without exposing stream URLs', async () => {
    const movie = await prisma.movie.findUnique({ where: { tmdbId } })
    await prisma.movie.update({ where: { id: movie.id }, data: { streamUrl: 'https://example.com/test.mp4' } })
    const home = new HomepageService({ prisma, config: { JWT_REFRESH_SECRET: 'test-only-key' } })
    const sessionId = randomUUID()
    await home.record({ movieId: movie.id, kind: 'detail_view', sessionId }, { ip: '127.0.0.1' })
    await home.record({ movieId: movie.id, kind: 'detail_view', sessionId }, { ip: '127.0.0.1' })
    await home.record({ movieId: movie.id, kind: 'playback_start', sessionId }, { ip: '127.0.0.1' })
    expect(await prisma.contentActivity.count({ where: { movieId: movie.id } })).toBe(2)
    const result = await home.get()
    expect(result.sections.find(({ id }) => id === 'top-10').items.map(({ id }) => id)).toContain(movie.id)
    expect(JSON.stringify(result)).not.toContain('https://example.com/test.mp4')
  })

  it('loads authenticated recommendations and resume progress from real activity', async () => {
    const movie = await prisma.movie.findUnique({ where: { tmdbId } })
    const user = await prisma.user.create({ data: { email: `test-${randomUUID()}@example.com`, name: 'Test viewer', passwordHash: 'test-only-hash' } })
    await prisma.favorite.create({ data: { userId: user.id, movieId: movie.id } })
    const list = await prisma.watchlist.create({ data: { userId: user.id } })
    await prisma.watchlistItem.create({ data: { watchlistId: list.id, movieId: movie.id } })
    await prisma.watchHistory.create({ data: { userId: user.id, movieId: movie.id, progressSeconds: 30, durationSeconds: 100 } })
    const home = new HomepageService({ prisma, config: { JWT_REFRESH_SECRET: 'test-only-key' } })
    const signals = await home.userSignals(user.id)
    expect(signals.favorites).toHaveLength(1)
    expect(signals.watchlist.items).toHaveLength(1)
    const result = await home.get(user.id)
    expect(result.sections.find(({ id }) => id === 'continue').items[0]).toMatchObject({ id: movie.id, progress: { current: 30 } })
    expect(result.sections.find(({ id }) => id === 'recommended')?.items.map(({ id }) => id) || []).not.toContain(movie.id)
  })

  it('serves guest home, validates activity, and invalidates Redis after an import', async () => {
    service.redis = connection
    await service.invalidatePublicCache()
    const response = await supertest(app).get('/api/v1/home').expect(200)
    expect(response.body.data).toHaveProperty('sections')
    const key = 'cineverse:public:home:snapshot:v1'
    expect(await connection.get(key)).toBeTruthy()
    await supertest(app).post('/api/v1/activity').send({ movieId: 'invalid', kind: 'detail_view' }).expect(422)
    await supertest(app).post('/api/v1/favorites').send({ movieId: randomUUID() }).expect(401)
    const job = await service.queueImport(tmdbId + 3, 'movie', null, [categoryIds[0]])
    await (await queue.getJob(job.id)).waitUntilFinished(events, 15000)
    expect(await connection.get(key)).toBeNull()
  })
})
