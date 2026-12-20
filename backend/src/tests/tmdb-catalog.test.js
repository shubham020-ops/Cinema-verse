import { describe, expect, it, vi } from 'vitest'
import express from 'express'
import supertest from 'supertest'
import { TMDBCatalogService, normalizeVideos } from '../services/tmdbCatalog.service.js'
import { createTMDBCatalogRouter } from '../routes/tmdbCatalog.routes.js'

function setup() {
  const values = new Map()
  const redis = {
    get: vi.fn(async (key) => values.get(key) || null),
    set: vi.fn(async (key, value, _mode, _ttl, condition) => {
      if (condition === 'NX' && values.has(key)) return null
      values.set(key, value)
      return 'OK'
    }),
    eval: vi.fn(async (_script, _count, key, token) => { if (values.get(key) === token) values.delete(key) }),
  }
  const result = { id: 42, title: 'Movie', name: 'Show', release_date: '2024-01-01', first_air_date: '2023-01-01', genre_ids: [18], vote_average: 8 }
  const tmdb = { request: vi.fn(async (path) => {
    if (path.includes('/videos')) return { results: [{ key: 'abcdefghijk', site: 'YouTube', type: 'Trailer', official: true, name: 'Official' }] }
    if (path.includes('/genre/') || path.startsWith('/genre/')) return { genres: [{ id: 18, name: 'Drama' }] }
    if (/^\/(movie|tv)\/\d+$/.test(path)) return { ...result, number_of_seasons: 2, credits: { cast: [{ name: 'Actor' }] }, similar: { results: [result] } }
    return { page: 1, total_pages: 3, total_results: 42, results: [result, { id: 9, media_type: 'person', name: 'Person' }] }
  }) }
  const service = new TMDBCatalogService({ tmdb, redis, config: { TMDB_IMAGE_BASE_URL: 'https://image.tmdb.org/t/p' } })
  const prisma = { movie: { findFirst: vi.fn(async () => ({ id: 'local-id', tmdbId: 42, streamUrl: 'https://example.invalid/video' })) } }
  const app = express()
  app.use('/api/v1', createTMDBCatalogRouter({ service, prisma, rate: (_req, _res, next) => next() }))
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: error.code }))
  return { service, tmdb, redis, app, prisma }
}

describe('TMDB catalog', () => {
  it('uses distinct movie and TV endpoints and filters with supported discover parameters', async () => {
    const { app, tmdb } = setup()
    const response = await supertest(app).get('/api/v1/catalog/tmdb/movie?genreId=18&sort=recent&page=2').expect(200)
    expect(response.body.data.items[0]).toMatchObject({ id: 'tmdb-movie-42', mediaType: 'movie' })
    expect(tmdb.request).toHaveBeenCalledWith('/discover/movie', expect.objectContaining({ page: 2, with_genres: 18, sort_by: 'primary_release_date.desc' }))
    const tv = await supertest(app).get('/api/v1/catalog/tmdb/tv?strategy=airing').expect(200)
    expect(tv.body.data.items[0]).toMatchObject({ id: 'tmdb-tv-42', mediaType: 'tv', type: 'Series' })
    expect(tmdb.request).toHaveBeenCalledWith('/tv/airing_today', expect.any(Object))
    await supertest(app).get('/api/v1/catalog/tmdb/tv?strategy=now').expect(400)
    await supertest(app).get('/api/v1/catalog/tmdb/movie?page=501').expect(400)
  })

  it('caches results and coalesces concurrent requests', async () => {
    const { service, tmdb } = setup()
    const results = await Promise.all([service.discover('movie'), service.discover('movie'), service.discover('movie')])
    expect(results[0]).toEqual(results[1])
    await service.discover('movie')
    expect(tmdb.request).toHaveBeenCalledTimes(1)
  })

  it('continues without Redis when the cache is unavailable', async () => {
    const { service, redis } = setup()
    redis.get.mockRejectedValue(new Error('offline'))
    redis.set.mockRejectedValue(new Error('offline'))
    await expect(service.discover('tv', { strategy: 'popular' })).resolves.toMatchObject({ totalPages: 3 })
  })

  it('returns prioritized valid YouTube trailers and resolves imported IDs by type', async () => {
    expect(normalizeVideos({ results: [
      { site: 'YouTube', key: 'abcdefghijk', type: 'Clip', official: true },
      { site: 'YouTube', key: '12345678901', type: 'Trailer', official: true },
      { site: 'Vimeo', key: '12345678901', type: 'Trailer', official: true },
      { site: 'YouTube', key: 'bad', type: 'Trailer', official: true },
    ] }).map((v) => v.type)).toEqual(['Trailer', 'Clip'])
    const { app, tmdb, prisma } = setup()
    await supertest(app).get('/api/v1/tv/42/videos').expect(200)
    await supertest(app).get('/api/v1/movies/a1251ed5-e54b-4a33-bab2-1c66f7a6e219/videos').expect(200)
    expect(prisma.movie.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ type: 'MOVIE', status: 'PUBLISHED' }) }))
    expect(tmdb.request).toHaveBeenCalledWith('/tv/42/videos')
    await supertest(app).get('/api/v1/movies/bad/videos').expect(400)
  })

  it('loads typed details, genres and deduplicates media types in multi search', async () => {
    const { app } = setup()
    const detail = await supertest(app).get('/api/v1/catalog/tmdb/tv/42').expect(200)
    expect(detail.body.data).toMatchObject({ mediaType: 'tv', seasonCount: 2, credits: { cast: [{ name: 'Actor' }] }, localTitle: { id: 'local-id', hasStream: true } })
    expect(JSON.stringify(detail.body.data)).not.toContain('example.invalid')
    const genres = await supertest(app).get('/api/v1/catalog/tmdb/genres/movie').expect(200)
    expect(genres.body.data).toEqual([{ id: 18, name: 'Drama' }])
    const search = await supertest(app).get('/api/v1/catalog/tmdb/search?query=story&type=multi').expect(200)
    expect(search.body.data.items).toEqual([])
    await supertest(app).get('/api/v1/catalog/tmdb/search?query=').expect(400)
  })
})


describe('Indian discovery and TV resources', () => {
  it('requires India origin for every Indian shelf and keeps search worldwide', async () => {
    const { service, tmdb } = setup()
    for (const strategy of ['trending', 'popular', 'top', 'now', 'upcoming', 'discover']) {
      await service.discover('movie', { origin: 'IN', strategy, language: 'te' })
      const call = tmdb.request.mock.calls.at(-1)
      expect(call[0]).toBe('/discover/movie')
      expect(call[1]).toMatchObject({ with_origin_country: 'IN', region: 'IN', with_original_language: 'te' })
    }
    await service.search('Avatar', 'movie', 1)
    expect(tmdb.request).toHaveBeenLastCalledWith('/search/movie', { query: 'Avatar', page: 1, include_adult: false })
    await service.discover('tv', { origin: 'IN', strategy: 'trending' })
    expect(tmdb.request).toHaveBeenLastCalledWith('/discover/tv', expect.objectContaining({ with_origin_country: 'IN', 'first_air_date.gte': expect.any(String) }))
    await expect(service.discover('tv', { origin: 'US' })).rejects.toMatchObject({ status: 400 })
  })
  it('deduplicates the regional carousel and serves person and episode resources', async () => {
    const { service, app, tmdb } = setup()
    const featured = await supertest(app).get('/api/v1/auth/featured-movies').expect(200)
    expect(new Set(featured.body.data.map((item) => item.id)).size).toBe(featured.body.data.length)
    await supertest(app).get('/api/v1/people/42/credits').expect(200)
    expect(tmdb.request).toHaveBeenCalledWith('/person/42/combined_credits')
    await supertest(app).get('/api/v1/tv/42/seasons/1/episodes/2').expect(200)
    expect(tmdb.request).toHaveBeenCalledWith('/tv/42/season/1/episode/2')
    await service.season(42, 1)
    expect(tmdb.request).toHaveBeenCalledWith('/tv/42/season/1')
  })
})


it('curates series using TV types and ongoing status', async () => {
  const { app, tmdb } = setup()
  await supertest(app).get('/api/v1/catalog/tmdb/tv?series=true&strategy=onair').expect(200)
  expect(tmdb.request).toHaveBeenCalledWith('/discover/tv', expect.objectContaining({ with_type: '2|4', with_status: '0|2', 'air_date.gte': expect.any(String) }))
  await supertest(app).get('/api/v1/catalog/tmdb/movie?series=true').expect(400)
})
