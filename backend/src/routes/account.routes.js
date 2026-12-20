import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '../generated/prisma/client.js'
import { failure, success } from '../http/response.js'
import { validate } from '../http/validate.js'
import { historyCreateSchema, historyPatchSchema, idParamSchema, reviewSchema, uuidParamSchema, watchlistAddSchema } from '../validation/userContent.js'

export function createAccountRouter({ prisma, catalog, authMiddleware }) {
  const router = Router()
  const signedIn = authMiddleware.required
  const watchlistMovieInclude = {
    genres: { include: { genre: true } },
    tvShow: { include: { seasons: { orderBy: { seasonNumber: 'asc' } } } },
  }

  router.get(['/watchlist', '/me/watchlist'], signedIn, async (req, res) => {
    const watchlist = await prisma.watchlist.findUnique({
      where: { userId: req.user.id },
      include: {
        items: {
          orderBy: { createdAt: 'desc' },
          include: { movie: { include: watchlistMovieInclude } },
        },
      },
    })
    return success(res, (watchlist?.items || []).map(({ movie }) => catalogTitle(movie)))
  })

  router.post(['/watchlist', '/me/watchlist'], signedIn, validate(watchlistAddSchema), async (req, res) => {
    const id = req.body.movieId || req.body.titleId
    const movie = await catalog.findById(id)
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    await prisma.$transaction(async (tx) => {
      const watchlist = await tx.watchlist.upsert({ where: { userId: req.user.id }, update: {}, create: { userId: req.user.id } })
      await tx.watchlistItem.upsert({ where: { watchlistId_movieId: { watchlistId: watchlist.id, movieId: movie.id } }, update: {}, create: { watchlistId: watchlist.id, movieId: movie.id } })
    })
    return success(res, movie, 'Added to your list.', 201)
  })
  router.delete(['/watchlist/:movieId', '/me/watchlist/:movieId'], signedIn, validate({ safeParse: (value) => {
    return z.object({ movieId: z.string().trim().min(1).max(180) }).passthrough().safeParse(value)
  } }, 'params'), async (req, res) => {
    const movie = await catalog.findById(req.params.movieId)
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    const watchlist = await prisma.watchlist.findUnique({ where: { userId: req.user.id }, select: { id: true } })
    if (watchlist) await prisma.watchlistItem.deleteMany({ where: { watchlistId: watchlist.id, movieId: movie.id } })
    return success(res, null, 'Removed from your list.')
  })

  router.get('/history', signedIn, async (req, res) => {
    const page = Math.max(1, Math.min(10000, Number(req.query.page) || 1))
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 24))
    const [items, total] = await prisma.$transaction([
      prisma.watchHistory.findMany({ where: { userId: req.user.id }, include: { movie: { include: { genres: { include: { genre: true } } } }, episode: true }, orderBy: { lastWatchedAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.watchHistory.count({ where: { userId: req.user.id } }),
    ])
    return success(res, { items: items.map((item) => ({ ...catalogTitle(item.movie), progress: item.progressSeconds, progressSeconds: item.progressSeconds, durationSeconds: item.durationSeconds, completed: item.completed, lastWatchedAt: item.lastWatchedAt, episode: item.episode ? { id: item.episode.id, number: item.episode.episodeNumber, name: item.episode.name } : null })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
  })
  router.post('/history', signedIn, validate(historyCreateSchema), async (req, res) => {
    const movie = await catalog.findById(req.body.movieId || req.body.titleId)
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    if (req.body.episodeId) {
      const episode = await prisma.episode.findFirst({ where: { id: req.body.episodeId, season: { tvShow: { movieId: movie.id } } }, select: { id: true } })
      if (!episode) return failure(res, 404, 'The requested episode could not be found for this title.', 'EPISODE_NOT_FOUND')
    }
    const uniqueWhere = { userId: req.user.id, movieId: movie.id, episodeId: req.body.episodeId || null }
    const existing = await prisma.watchHistory.findFirst({ where: uniqueWhere, select: { id: true } })
    const data = { progressSeconds: req.body.progressSeconds, durationSeconds: req.body.durationSeconds ?? null, completed: req.body.completed, lastWatchedAt: new Date() }
    const record = existing
      ? await prisma.watchHistory.update({ where: { id: existing.id }, data })
      : await prisma.watchHistory.create({ data: { ...uniqueWhere, ...data } }).catch(async (error) => {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error
        return prisma.watchHistory.findFirstOrThrow({ where: uniqueWhere }).then(({ id }) => prisma.watchHistory.update({ where: { id }, data }))
      })
    return success(res, { id: record.id, movieId: record.movieId, progressSeconds: record.progressSeconds, durationSeconds: record.durationSeconds, completed: record.completed, lastWatchedAt: record.lastWatchedAt }, 'Watch progress saved.', 201)
  })
  router.patch('/history/:id', signedIn, validate(uuidParamSchema, 'params'), validate(historyPatchSchema), async (req, res) => {
    const existing = await prisma.watchHistory.findFirst({ where: { id: req.params.id, userId: req.user.id }, select: { id: true } })
    if (!existing) return failure(res, 404, 'The requested history entry could not be found.', 'NOT_FOUND')
    const data = { ...req.body, lastWatchedAt: new Date() }
    const result = await prisma.watchHistory.update({ where: { id: existing.id }, data })
    return success(res, { id: result.id, progressSeconds: result.progressSeconds, completed: result.completed, lastWatchedAt: result.lastWatchedAt })
  })
  router.delete('/history/:id', signedIn, validate(uuidParamSchema, 'params'), async (req, res) => {
    const result = await prisma.watchHistory.deleteMany({ where: { id: req.params.id, userId: req.user.id } })
    if (!result.count) return failure(res, 404, 'The requested history entry could not be found.', 'NOT_FOUND')
    return success(res, null, 'Watch history entry removed.')
  })
  router.delete('/history', signedIn, async (req, res) => {
    const result = await prisma.watchHistory.deleteMany({ where: { userId: req.user.id } })
    return success(res, { deleted: result.count }, 'Watch history cleared.')
  })

  router.patch('/reviews/:id', signedIn, validate(uuidParamSchema, 'params'), validate(reviewSchema.partial()), async (req, res) => {
    const existing = await prisma.review.findFirst({ where: { id: req.params.id, userId: req.user.id, deletedAt: null }, select: { id: true, movieId: true } })
    if (!existing) return failure(res, 404, 'The requested review could not be found.', 'NOT_FOUND')
    const review = await prisma.review.update({ where: { id: existing.id }, data: req.body, select: { id: true, title: true, body: true, rating: true, createdAt: true, updatedAt: true } })
    if (req.body.rating) {
      await prisma.rating.upsert({ where: { userId_movieId: { userId: req.user.id, movieId: existing.movieId } }, update: { score: req.body.rating }, create: { userId: req.user.id, movieId: existing.movieId, score: req.body.rating } })
      const aggregate = await prisma.rating.aggregate({ where: { movieId: existing.movieId }, _avg: { score: true }, _count: { score: true } })
      await prisma.movie.update({ where: { id: existing.movieId }, data: { rating: aggregate._avg.score || 0, voteCount: aggregate._count.score } })
    }
    return success(res, review, 'Review updated.')
  })
  router.delete('/reviews/:id', signedIn, validate(uuidParamSchema, 'params'), async (req, res) => {
    const existing = await prisma.review.findFirst({ where: { id: req.params.id, userId: req.user.id, deletedAt: null }, select: { id: true } })
    if (!existing) return failure(res, 404, 'The requested review could not be found.', 'NOT_FOUND')
    await prisma.review.update({ where: { id: existing.id }, data: { deletedAt: new Date() } })
    return success(res, null, 'Review removed.')
  })

  router.get('/notifications', signedIn, async (req, res) => {
    const notifications = await prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 100 })
    return success(res, notifications.map((item) => ({ ...item, read: Boolean(item.readAt) })))
  })
  router.patch('/notifications/:id/read', signedIn, validate(uuidParamSchema, 'params'), async (req, res) => {
    const result = await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: { readAt: new Date() } })
    if (!result.count) return failure(res, 404, 'The requested notification could not be found.', 'NOT_FOUND')
    return success(res, null, 'Notification marked as read.')
  })
  router.put('/notifications/:id/read', signedIn, validate(uuidParamSchema, 'params'), async (req, res) => {
    const result = await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: { readAt: new Date() } })
    if (!result.count) return failure(res, 404, 'The requested notification could not be found.', 'NOT_FOUND')
    return success(res, null, 'Notification marked as read.')
  })
  router.patch('/notifications/read-all', signedIn, async (req, res) => {
    const result = await prisma.notification.updateMany({ where: { userId: req.user.id, readAt: null }, data: { readAt: new Date() } })
    return success(res, { updated: result.count }, 'Notifications marked as read.')
  })

  return router
}

function catalogTitle(movie) {
  const genres = movie.genres?.map(({ genre }) => genre.name) || []
  return {
    id: movie.id, tmdbId: movie.tmdbId, title: movie.title, type: movie.type === 'SERIES' ? 'Series' : 'Movie',
    year: movie.year, releaseDate: movie.releaseDate, duration: movie.duration, rating: movie.rating,
    popularity: movie.popularity, genre: genres[0] || '', genres, description: movie.description,
    posterUrl: movie.posterUrl, backdropUrl: movie.backdropUrl, original: movie.original, featured: movie.featured,
  }
}
