import { z } from 'zod'

export const idParamSchema = z.object({ id: z.string().trim().min(1).max(180) }).passthrough()
export const uuidParamSchema = z.object({ id: z.string().uuid() }).passthrough()
export const titleParamSchema = z.object({ id: z.string().trim().min(1).max(180) }).passthrough()

export const watchlistAddSchema = z.object({ movieId: z.string().trim().min(1).max(180).optional(), titleId: z.string().trim().min(1).max(180).optional() }).refine((data) => data.movieId || data.titleId, 'movieId is required.')

export const historyCreateSchema = z.object({
  movieId: z.string().trim().min(1).max(180).optional(),
  titleId: z.string().trim().min(1).max(180).optional(),
  episodeId: z.string().uuid().optional().nullable(),
  progressSeconds: z.coerce.number().int().min(0).max(24 * 60 * 60).default(0),
  durationSeconds: z.coerce.number().int().min(1).max(24 * 60 * 60).optional().nullable(),
  completed: z.boolean().default(false),
}).refine((data) => data.movieId || data.titleId, 'movieId is required.')

export const historyPatchSchema = z.object({
  progressSeconds: z.coerce.number().int().min(0).max(24 * 60 * 60).optional(),
  durationSeconds: z.coerce.number().int().min(1).max(24 * 60 * 60).optional().nullable(),
  completed: z.boolean().optional(),
}).strict()

export const reviewSchema = z.object({
  title: z.string().trim().max(160).optional().nullable(),
  body: z.string().trim().min(5).max(4000),
  rating: z.coerce.number().int().min(1).max(10).optional().nullable(),
}).strict()

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(320),
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(10).max(4000),
}).strict()
