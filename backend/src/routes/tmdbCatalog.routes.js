import { Router } from 'express'
import { z } from 'zod'
import { success, failure } from '../http/response.js'

const type = z.enum(['movie', 'tv'])
const page = z.coerce.number().int().min(1).max(500).default(1)
const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const discovery = z.object({
  strategy: z.enum(['discover', 'trending', 'popular', 'top', 'now', 'upcoming', 'airing', 'onair']).default('discover'),
  page, genreId: id.optional(), sort: z.enum(['popular', 'rating', 'recent']).default('popular'),
  year: z.coerce.number().int().min(1870).max(2100).optional(), language: z.string().regex(/^[a-z]{2}$/).optional(),
  series: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  origin: z.literal('IN').optional(), country: z.string().regex(/^[A-Z]{2}$/).optional(), rating: z.coerce.number().min(0).max(10).optional(),
})
const search = z.object({ query: z.string().trim().min(1).max(120), type: z.enum(['movie', 'tv', 'multi']).default('multi'), page })

function parse(schema, value, res) {
  const result = schema.safeParse(value)
  if (!result.success) { failure(res, 400, 'Invalid catalog request.', 'INVALID_CATALOG_REQUEST'); return null }
  return result.data
}

export function createTMDBCatalogRouter({ service, prisma, rate }) {
  const router = Router()
  router.get('/auth/featured-movies', rate, async (_req, res) => success(res, await service.featuredIndian()))
  router.get('/people/indian', async (_req, res) => success(res, await service.indianPeople()))
  for (const [suffix, part] of [['', 'detail'], ['/credits', 'credits'], ['/external-ids', 'external-ids']]) {
    router.get('/people/:id' + suffix, async (req, res, next) => {
      if (!/^\d+$/.test(req.params.id)) return next()
      const personId = parse(id, req.params.id, res)
      if (personId) return success(res, await service.person(personId, part))
    })
  }
  router.get('/tv/:id/seasons/:seasonNumber/episodes/:episodeNumber', async (req, res) => {
    const params = parse(z.object({ id, seasonNumber: z.coerce.number().int().min(0).max(1000), episodeNumber: id }), req.params, res)
    if (params) return success(res, await service.season(params.id, params.seasonNumber, params.episodeNumber))
  })
  router.get('/tv/:id/seasons/:seasonNumber', async (req, res) => {
    const params = parse(z.object({ id, seasonNumber: z.coerce.number().int().min(0).max(1000) }), req.params, res)
    if (params) return success(res, await service.season(params.id, params.seasonNumber))
  })
  router.get('/tv/:id', async (req, res) => {
    const titleId = parse(id, req.params.id, res)
    if (titleId) return success(res, await service.detail('tv', titleId))
  })
  router.get('/catalog/tmdb/genres/:type', async (req, res) => {
    const params = parse(type, req.params.type, res)
    if (params) return success(res, await service.genres(params))
  })
  router.get('/catalog/tmdb/search', rate, async (req, res) => {
    const query = parse(search, req.query, res)
    if (query) return success(res, await service.search(query.query, query.type, query.page))
  })
  router.get('/catalog/tmdb/:type/recommended', async (req, res) => {
    const mediaType = parse(type, req.params.type, res)
    const series = parse(z.enum(['true', 'false']).default('false'), req.query.series, res)
    if (mediaType && series) return success(res, await service.recommended(mediaType, series === 'true'))
  })
  router.get('/catalog/tmdb/:type/:id', async (req, res) => {
    const params = parse(z.object({ type, id }), req.params, res)
    if (!params) return
    const detail = await service.detail(params.type, params.id)
    const local = await prisma.movie.findFirst({
      where: { tmdbId: params.id, type: params.type === 'movie' ? 'MOVIE' : 'SERIES', status: 'PUBLISHED', deletedAt: null },
      select: { id: true, streamUrl: true, streamVariants: true },
    })
    return success(res, { ...detail, localTitle: local ? { id: local.id, hasStream: Boolean(local.streamUrl || (Array.isArray(local.streamVariants) && local.streamVariants.length)) } : null })
  })
  router.get('/catalog/tmdb/:type', async (req, res) => {
    const params = parse(type, req.params.type, res)
    if (!params) return
    const query = parse(discovery, req.query, res)
    if (query) return success(res, await service.discover(params, query))
  })
  const videos = (mediaType) => async (req, res) => {
    let tmdbId
    if (/^\d+$/.test(req.params.id)) tmdbId = Number(req.params.id)
    else {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) return failure(res, 400, 'Invalid title ID.', 'INVALID_CATALOG_REQUEST')
      const record = await prisma.movie.findFirst({ where: { id: req.params.id, type: mediaType === 'movie' ? 'MOVIE' : 'SERIES', status: 'PUBLISHED' }, select: { tmdbId: true } })
      if (!record?.tmdbId) return failure(res, 404, 'No TMDB title is associated with this item.', 'NOT_FOUND')
      tmdbId = record.tmdbId
    }
    if (!Number.isSafeInteger(tmdbId) || tmdbId < 1) return failure(res, 400, 'Invalid title ID.', 'INVALID_CATALOG_REQUEST')
    return success(res, await service.videos(mediaType, tmdbId))
  }
  router.get('/movies/:id/videos', videos('movie'))
  router.get('/tv/:id/videos', videos('tv'))
  return router
}







