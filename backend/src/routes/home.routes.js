import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../http/validate.js'
import { success, failure } from '../http/response.js'
import { HomepageService } from '../services/homepage.service.js'

const activitySchema = z.object({
  movieId: z.string().uuid(),
  sessionId: z.string().uuid(),
  kind: z.enum(['detail_view', 'play_click', 'playback_start', 'progress', 'completed']),
  progressSeconds: z.number().int().min(0).max(86400).optional(),
}).strict().refine((value) => value.kind !== 'progress' || value.progressSeconds !== undefined, 'Progress is required.')
const favoriteSchema = z.object({ movieId: z.string().uuid() }).strict()
const favoriteParam = z.object({ id: z.string().uuid() })

export function createHomeRouter({ prisma, redis, config, authMiddleware, activityRate }) {
  const router = Router()
  const home = new HomepageService({ prisma, redis, config })
  router.get('/home', authMiddleware.optional, async (req, res) => {
    res.set('Cache-Control', 'private, no-store')
    return success(res, await home.get(req.user?.id), 'Homepage loaded.')
  })
  router.post('/activity', activityRate, authMiddleware.optional, validate(activitySchema), async (req, res) => {
    await home.record(req.body, { userId: req.user?.id, ip: req.ip })
    return success(res, null, 'Activity recorded.', 201)
  })
  router.post('/favorites', authMiddleware.required, activityRate, validate(favoriteSchema), async (req, res) => {
    const movie = await prisma.movie.findFirst({ where: { id: req.body.movieId, status: 'PUBLISHED', deletedAt: null }, select: { id: true } })
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    await prisma.favorite.upsert({ where: { userId_movieId: { userId: req.user.id, movieId: movie.id } }, create: { userId: req.user.id, movieId: movie.id }, update: {} })
    return success(res, null, 'Added to favorites.', 201)
  })
  router.delete('/favorites/:id', authMiddleware.required, activityRate, validate(favoriteParam, 'params'), async (req, res) => {
    await prisma.favorite.deleteMany({ where: { userId: req.user.id, movieId: req.params.id } })
    return success(res, null, 'Removed from favorites.')
  })
  router.get('/favorites/:id', authMiddleware.required, validate(favoriteParam, 'params'), async (req, res) => {
    const favorite = await prisma.favorite.findUnique({ where: { userId_movieId: { userId: req.user.id, movieId: req.params.id } }, select: { id: true } })
    return success(res, { favorite: Boolean(favorite) })
  })
  return router
}
