import { PrismaPg } from '@prisma/adapter-pg'
import { describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '../generated/prisma/client.js'
import { AdminCatalogService } from '../services/adminCatalog.service.js'
import { TMDBError } from '../services/tmdb.client.js'
import { importConfirmSchema } from '../validation/catalog.js'

function harness() {
  const job = { id: 'job-1', tmdbId: 42, mediaType: 'MOVIE', status: 'QUEUED' }
  const movie = { id: 'movie-1', tmdbId: 42, title: 'Example', type: 'MOVIE', status: 'PUBLISHED', genres: [], cast: [], crew: [], streamVariants: [] }
  const tx = {
    movie: { create: vi.fn(async () => movie), findUnique: vi.fn(async () => movie) },
    movieCast: { deleteMany: vi.fn() }, movieCrew: { deleteMany: vi.fn() },
    person: { findMany: vi.fn(async () => []) }, tVShow: { deleteMany: vi.fn(), upsert: vi.fn() },
    adminAuditLog: { create: vi.fn() }, tMDBImportJob: { update: vi.fn() }, tMDBSyncHistory: { create: vi.fn() },
  }
  const prisma = {
    tMDBImportJob: {
      findFirst: vi.fn(async () => null), findUnique: vi.fn(async () => job),
      create: vi.fn(async () => job), update: vi.fn(async () => job),
    },
    movie: { findUnique: vi.fn(async () => null) },
    $transaction: vi.fn(async (callback) => callback(tx)),
  }
  const queue = { add: vi.fn(async () => ({ id: job.id })) }
  const tmdb = { movie: vi.fn(async () => ({ id: 42, title: 'Example', overview: 'A story.', genres: [{ name: 'Drama' }] })) }
  const service = new AdminCatalogService({ prisma, tmdb, queues: { 'tmdb-imports': queue }, config: { TMDB_IMAGE_BASE_URL: 'https://image.tmdb.org/t/p' } })
  return { service, prisma, tx, queue, tmdb, job, movie }
}

describe('TMDB import', () => {
  it('uses the delegates exposed by the generated Prisma Client', async () => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: 'postgresql://localhost:1/test' }) })
    expect(typeof prisma.tMDBImportJob.findFirst).toBe('function')
    expect(typeof prisma.tMDBSyncHistory.create).toBe('function')
    expect(typeof prisma.tVShow.upsert).toBe('function')
    await prisma.$disconnect()
  })

  it('reuses the same BullMQ job ID when retrying a queued import', async () => {
    const { service, prisma, queue, job } = harness()
    await expect(service.queueImport(42, 'movie', 'admin-1')).resolves.toBe(job)
    expect(prisma.tMDBImportJob.create).toHaveBeenCalledWith({ data: { tmdbId: 42, mediaType: 'MOVIE', requestedBy: 'admin-1', categoryIds: [] } })
    expect(queue.add).toHaveBeenCalledWith('import-title', { importJobId: 'job-1', tmdbId: 42, mediaType: 'movie' }, { jobId: 'job-1', timeout: 120_000 })

    prisma.tMDBImportJob.findFirst.mockResolvedValueOnce(job)
    await expect(service.queueImport(42, 'movie', 'admin-1')).resolves.toBe(job)
    expect(prisma.tMDBImportJob.create).toHaveBeenCalledTimes(1)
    expect(queue.add).toHaveBeenCalledTimes(2)
    expect(queue.add.mock.calls[1]).toEqual(queue.add.mock.calls[0])
  })

  it('rejects an existing title without changing it or enqueueing another job', async () => {
    const { service, prisma, queue, movie } = harness()
    prisma.movie.findUnique.mockResolvedValueOnce(movie)
    await expect(service.queueImport(42, 'movie', 'admin-1')).rejects.toMatchObject({ statusCode: 409, code: 'TMDB_DUPLICATE' })
    expect(prisma.tMDBImportJob.create).not.toHaveBeenCalled()
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('records queue failures instead of reporting success', async () => {
    const { service, prisma, queue } = harness()
    queue.add.mockRejectedValueOnce(new Error('Queue unavailable'))
    await expect(service.queueImport(42, 'movie', 'admin-1')).rejects.toMatchObject({ statusCode: 503, code: 'IMPORT_QUEUE_UNAVAILABLE' })
    expect(prisma.tMDBImportJob.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1' }, data: expect.objectContaining({ status: 'FAILED', errorCode: 'QUEUE_FAILED' }),
    }))
  })

  it('keeps an existing queued job recoverable when re-enqueueing fails', async () => {
    const { service, prisma, queue, job } = harness()
    prisma.tMDBImportJob.findFirst.mockResolvedValueOnce(job)
    queue.add.mockRejectedValueOnce(new Error('Queue unavailable'))
    await expect(service.queueImport(42, 'movie', 'admin-1')).rejects.toMatchObject({ statusCode: 503, code: 'IMPORT_QUEUE_UNAVAILABLE' })
    expect(prisma.tMDBImportJob.update).not.toHaveBeenCalled()
  })

  it('persists the title, completion and sync history in the same transaction', async () => {
    const { service, prisma, tx, movie } = harness()
    await expect(service.importJob('job-1', 42, 'movie')).resolves.toEqual({ id: movie.id, title: movie.title })
    expect(prisma.$transaction).toHaveBeenCalledOnce()
    expect(tx.movie.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tmdbId: 42, title: 'Example' }) }))
    expect(tx.tVShow.deleteMany).toHaveBeenCalledWith({ where: { movieId: movie.id } })
    expect(tx.tMDBImportJob.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'COMPLETED', movieId: movie.id }) }))
    expect(tx.tMDBSyncHistory.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tmdbId: 42, movieId: movie.id, action: 'IMPORT' }) })
  })

  it('returns the saved title on a completed job replay without importing again', async () => {
    const { service, prisma, tmdb, movie } = harness()
    prisma.tMDBImportJob.findUnique.mockResolvedValueOnce({ id: 'job-1', tmdbId: 42, mediaType: 'MOVIE', status: 'COMPLETED', movieId: movie.id })
    prisma.movie.findUnique.mockResolvedValueOnce({ id: movie.id, title: movie.title })
    await expect(service.importJob('job-1', 42, 'movie')).resolves.toEqual({ id: movie.id, title: movie.title })
    expect(tmdb.movie).not.toHaveBeenCalled()
    expect(prisma.$transaction).not.toHaveBeenCalled()
  })

  it('does not overwrite an existing title if another import wins the race', async () => {
    const { service, prisma, movie } = harness()
    prisma.movie.findUnique.mockResolvedValueOnce(movie)
    await expect(service.importJob('job-1', 42, 'movie')).rejects.toMatchObject({ code: 'TMDB_DUPLICATE' })
    expect(prisma.$transaction).not.toHaveBeenCalled()
    expect(prisma.tMDBImportJob.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED', errorCode: 'TMDB_DUPLICATE' }) }))
  })

  it('records worker failures with a safe error code', async () => {
    const { service, prisma, tmdb } = harness()
    tmdb.movie.mockRejectedValueOnce(new TMDBError('The requested TMDB resource was not found.', { status: 404, code: 'TMDB_NOT_FOUND' }))
    await expect(service.importJob('job-1', 42, 'movie')).rejects.toMatchObject({ code: 'TMDB_NOT_FOUND' })
    expect(prisma.$transaction).not.toHaveBeenCalled()
    expect(prisma.tMDBImportJob.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED', errorCode: 'TMDB_NOT_FOUND' }) }))
  })

  it('rejects invalid TMDB IDs before they reach PostgreSQL', () => {
    for (const tmdbId of [0, -1, 1.5, true, null, 'abc', 2147483648]) {
      expect(importConfirmSchema.safeParse({ tmdbId }).success).toBe(false)
    }
    const categoryIds = ['44d95ef5-57fb-4557-8b06-43df73cd6354']
    expect(importConfirmSchema.parse({ tmdbId: '42', categoryIds })).toEqual({ tmdbId: 42, mediaType: 'movie', categoryIds })
    expect(importConfirmSchema.safeParse({ tmdbId: 42, categoryIds: [] }).success).toBe(false)
    expect(importConfirmSchema.safeParse({ tmdbId: 42, categoryIds: ['invalid'] }).success).toBe(false)
  })
})
