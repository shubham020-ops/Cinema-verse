import { Router } from 'express'
import { z } from 'zod'
import { failure, success } from '../http/response.js'
import { validate } from '../http/validate.js'
import { catalogQuerySchema } from '../validation/catalog.js'
import { idParamSchema } from '../validation/userContent.js'
import { reviewSchema } from '../validation/userContent.js'
import { assertSafeMediaUrl } from '../security/mediaUrl.js'

const resultPage = (result) => successResult(result.items, result.pagination)
function successResult(items, pagination) { return { data: items, meta: { pagination } } }

export function createCatalogRouter({ catalog, prisma, auth, authMiddleware, rate, cache, playbackProvider, config }) {
  const router = Router()
  const publicGet = [cache]
  const list = (type) => async (req, res) => {
    const result = await catalog.list(req.query, type)
    return res.json({ success: true, ...resultPage(result), message: 'Catalog loaded.' })
  }

  router.get('/movies', ...publicGet, validate(catalogQuerySchema, 'query'), list('MOVIE'))
  router.get('/titles', ...publicGet, validate(catalogQuerySchema, 'query'), list())
  router.get(['/series'], ...publicGet, validate(catalogQuerySchema, 'query'), list('SERIES'))
  router.get(['/movies/top-rated', '/titles/top-rated'], ...publicGet, async (_req, res) => success(res, await catalog.shelf('top-rated')))
  router.get(['/movies/featured', '/titles/featured'], ...publicGet, async (_req, res) => success(res, await catalog.shelf('featured')))
  router.get(['/movies/trending', '/titles/trending'], ...publicGet, async (_req, res) => success(res, await catalog.shelf('trending')))
  router.get(['/movies/popular', '/titles/popular'], ...publicGet, async (_req, res) => success(res, await catalog.shelf('popular')))
  router.get(['/movies/upcoming', '/titles/upcoming'], ...publicGet, async (_req, res) => success(res, await catalog.shelf('upcoming')))
  const search = (type) => async (req, res) => {
    const query = req.query.q || req.query.query
    if (query) await catalog.addSearchTerm(query)
    const result = await catalog.list({ ...req.query, q: query }, type)
    return res.json({ success: true, ...resultPage(result), message: 'Search completed.' })
  }
  router.get('/movies/search', rate.search, validate(catalogQuerySchema, 'query'), search('MOVIE'))
  router.get('/titles/search', rate.search, validate(catalogQuerySchema, 'query'), search())
  router.get('/search/trending', ...publicGet, async (_req, res) => success(res, await catalog.trendingSearches()))
  router.get('/recommendations', authMiddleware.optional, async (req, res) => success(res, await catalog.recommended(req.user?.id)))
  router.get('/people/popular', ...publicGet, async (_req, res) => success(res, await catalog.popularPeople()))
  router.get('/catalog/filters', ...publicGet, async (req, res) => success(res, { filters: await catalog.filters(req.query.type) }))
  router.get('/genres', ...publicGet, async (_req, res) => success(res, await catalog.genres()))
  router.get('/genres/:slug/titles', ...publicGet, validate(idParamSchema, 'params'), validate(catalogQuerySchema, 'query'), async (req, res) => {
    const result = await catalog.genreTitles(req.params.slug, req.query)
    return res.json({ success: true, ...resultPage(result), message: 'Genre titles loaded.' })
  })
  router.get('/genres/:id/movies', ...publicGet, validate(idParamSchema, 'params'), validate(catalogQuerySchema, 'query'), async (req, res) => {
    const result = await catalog.genreTitles(req.params.id, req.query)
    return res.json({ success: true, ...resultPage(result), message: 'Genre titles loaded.' })
  })
  router.get('/genres/:id', ...publicGet, validate(idParamSchema, 'params'), async (req, res) => {
    const id = req.params.id
    const genre = await prisma.genre.findFirst({ where: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? { id } : { slug: id } })
    if (!genre) return failure(res, 404, 'The requested genre could not be found.', 'NOT_FOUND')
    return success(res, genre)
  })
  router.get('/series/:id', ...publicGet, validate(idParamSchema, 'params'), async (req, res) => {
    const series = await catalog.findById(req.params.id)
    if (!series || series.type !== 'Series') return failure(res, 404, 'The requested series could not be found.', 'NOT_FOUND')
    return success(res, series)
  })
  router.get(['/movies/:id', '/titles/:id'], ...publicGet, validate(idParamSchema, 'params'), async (req, res) => {
    const movie = await catalog.findById(req.params.id)
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    return success(res, movie)
  })
  router.get(['/series/:id/seasons', '/titles/:id/seasons'], ...publicGet, validate(idParamSchema, 'params'), async (req, res) => {
    const movie = await catalog.findById(req.params.id)
    if (!movie || movie.type !== 'Series') return failure(res, 404, 'The requested series could not be found.', 'NOT_FOUND')
    return success(res, movie.seasons.map(({ episodes, ...season }) => ({ ...season, episodeCount: episodes.length })))
  })
  router.get(['/series/:id/seasons/:seasonNumber/episodes', '/titles/:id/seasons/:seasonNumber/episodes'], ...publicGet, validate(idParamSchema, 'params'), async (req, res) => {
    const movie = await catalog.findById(req.params.id)
    const seasonNumber = Number(req.params.seasonNumber)
    const season = movie?.seasons.find((item) => item.number === seasonNumber)
    if (!season) return failure(res, 404, 'The requested season could not be found.', 'NOT_FOUND')
    return success(res, season.episodes)
  })

  router.get(['/movies/:id/reviews', '/titles/:id/reviews'], ...publicGet, validate(idParamSchema, 'params'), async (req, res) => {
    const movie = await catalog.findById(req.params.id)
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    const reviews = await prisma.review.findMany({ where: { movieId: movie.id, deletedAt: null }, include: { user: { select: { id: true, name: true, avatarKey: true } } }, orderBy: { createdAt: 'desc' }, take: 50 })
    return success(res, reviews.map(({ id, title, body, rating, createdAt, user }) => ({ id, title, body, rating, createdAt, user })))
  })

  router.get('/movies/:id/playback', authMiddleware.required, rate.playback, validate(idParamSchema, 'params'), validate(z.object({ episodeId: z.string().uuid().optional() }).strict(), 'query'), async (req, res) => {
    const movie = await catalog.findById(req.params.id)
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    const subscription = await prisma.subscription.findFirst({ where: { userId: req.user.id, status: 'ACTIVE', currentPeriodEnd: { gt: new Date() } } })
    if (!subscription) return failure(res, 403, 'An active subscription is required for playback.', 'SUBSCRIPTION_REQUIRED')
    let asset
    if (req.query.episodeId) {
      const episode = await prisma.episode.findFirst({
        where: { id: req.query.episodeId, season: { tvShow: { movieId: movie.id } } },
        select: { id: true, streamUrl: true },
      })
      if (!episode) return failure(res, 404, 'The requested episode could not be found for this title.', 'EPISODE_NOT_FOUND')
      asset = { episodeId: episode.id, sourceUrl: episode.streamUrl ? assertSafeMediaUrl(episode.streamUrl, config) : null, streamVariants: [], subtitleTracks: [] }
    } else {
      const source = await prisma.movie.findUnique({ where: { id: movie.id }, select: { streamUrl: true, streamVariants: true, subtitleTracks: true, audioTracks: true } })
      asset = {
        sourceUrl: source?.streamUrl ? assertSafeMediaUrl(source.streamUrl, config) : null,
        streamVariants: (source?.streamVariants || []).map((variant) => ({ quality: variant.quality, url: assertSafeMediaUrl(variant.url, config) })),
        subtitleTracks: (source?.subtitleTracks || []).map((track) => ({ language: track.language, label: track.label, url: assertSafeMediaUrl(track.url, config, 'subtitle') })),
        audioTracks: source?.audioTracks || [],
      }
    }
    const playback = await playbackProvider.authorizePlayback({ title: movie, user: req.user, asset })
    return success(res, playback)
  })
  router.post(['/movies/:id/reviews', '/titles/:id/reviews'], authMiddleware.required, validate(idParamSchema, 'params'), validate(reviewSchema), async (req, res) => {
    const movie = await catalog.findById(req.params.id)
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    const review = await prisma.review.upsert({
      where: { userId_movieId: { userId: req.user.id, movieId: movie.id } },
      update: { title: req.body.title || null, body: req.body.body, rating: req.body.rating ?? null, deletedAt: null },
      create: { userId: req.user.id, movieId: movie.id, title: req.body.title || null, body: req.body.body, rating: req.body.rating ?? null },
      select: { id: true, title: true, body: true, rating: true, createdAt: true, updatedAt: true },
    })
    if (req.body.rating) {
      await prisma.rating.upsert({ where: { userId_movieId: { userId: req.user.id, movieId: movie.id } }, update: { score: req.body.rating }, create: { userId: req.user.id, movieId: movie.id, score: req.body.rating } })
      const aggregate = await prisma.rating.aggregate({ where: { movieId: movie.id }, _avg: { score: true }, _count: { score: true } })
      await prisma.movie.update({ where: { id: movie.id }, data: { rating: aggregate._avg.score || 0, voteCount: aggregate._count.score } })
    }
    return success(res, review, 'Review saved.', 201)
  })
  return router
}
