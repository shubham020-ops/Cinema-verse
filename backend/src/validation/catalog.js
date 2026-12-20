import { z } from 'zod'

const optionalText = z.string().trim().max(2000).optional().or(z.literal(''))
const safeURL = z.string().url().refine((value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}, 'Use an absolute HTTPS URL without embedded credentials.')

export const catalogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  q: z.string().trim().max(120).optional(),
  query: z.string().trim().max(120).optional(),
  type: z.enum(['MOVIE', 'SERIES', 'Movie', 'Series', 'movie', 'series']).optional(),
  genre: z.string().trim().max(100).optional(),
  year: z.coerce.number().int().min(1880).max(2200).optional(),
  language: z.string().trim().max(80).optional(),
  country: z.string().trim().max(100).optional(),
  rating: z.coerce.number().min(0).max(10).optional(),
  quality: z.string().trim().max(40).optional(),
  sort: z.enum(['popular', 'rating', 'newest', 'oldest', 'title', 'title-desc', 'release']).default('popular'),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
}).passthrough()

const nameArray = z.array(z.union([
  z.string().trim().min(1).max(180),
  z.object({ name: z.string().trim().min(1).max(180), tmdbId: z.number().int().positive().optional(), character: z.string().max(180).optional(), job: z.string().max(120).optional(), profileUrl: safeURL.optional().nullable() }),
])).max(100)

const seasonSchema = z.object({
  number: z.coerce.number().int().min(0).max(1000).optional(),
  seasonNumber: z.coerce.number().int().min(0).max(1000).optional(),
  name: z.string().trim().max(180).optional(),
  overview: z.string().max(2000).optional(),
  episodes: z.array(z.record(z.string(), z.unknown())).max(500).optional(),
}).passthrough()

export const adminTitleSchema = z.object({
  title: z.string().trim().min(1).max(240),
  type: z.enum(['Movie', 'Series', 'MOVIE', 'SERIES']).default('Movie'),
  year: z.coerce.number().int().min(1880).max(2200).optional().nullable(),
  duration: z.coerce.number().int().min(1).max(1440).optional().nullable(),
  rating: z.coerce.number().min(0).max(10).default(0),
  voteCount: z.coerce.number().int().min(0).optional(),
  popularity: z.coerce.number().min(0).optional(),
  genre: z.union([z.string().max(500), z.array(z.string().max(80)).max(20)]).optional().default(''),
  genres: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  categoryIds: z.array(z.string().uuid()).max(30).refine((ids) => new Set(ids).size === ids.length).optional(),
  description: z.string().trim().max(10000).default(''),
  tagline: z.string().max(500).optional(),
  director: optionalText,
  cast: nameArray.default([]),
  crew: z.array(z.object({ name: z.string().trim().min(1).max(180), job: z.string().trim().max(120).default('Crew') })).max(100).default([]),
  language: optionalText,
  country: optionalText,
  certification: optionalText,
  quality: optionalText,
  posterUrl: safeURL.optional().or(z.literal('')),
  backdropUrl: safeURL.optional().or(z.literal('')),
  streamUrl: safeURL.optional().or(z.literal('')),
  streamVariants: z.array(z.object({ quality: z.string().max(40), url: safeURL })).max(20).optional(),
  subtitleTracks: z.array(z.object({ language: z.string().max(20), label: z.string().max(80), url: safeURL })).max(20).optional(),
  audioTracks: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  seasons: z.array(seasonSchema).max(100).default([]),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED', 'published', 'draft']).default('PUBLISHED'),
  original: z.boolean().default(false),
  featured: z.boolean().default(false),
  tmdbId: z.coerce.number().int().positive().optional().nullable(),
  releaseDate: z.coerce.date().optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional(),
}).strict()

export const importSearchSchema = z.object({ query: z.string().trim().min(1).max(120), mediaType: z.enum(['movie', 'tv']).default('movie') })
export const tmdbIdSchema = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.number().int().positive().max(2147483647))
export const importConfirmSchema = z.object({
  tmdbId: tmdbIdSchema,
  mediaType: z.enum(['movie', 'tv']).default('movie'),
  categoryIds: z.array(z.string().uuid()).min(1).max(30).refine((ids) => new Set(ids).size === ids.length),
}).strict()
