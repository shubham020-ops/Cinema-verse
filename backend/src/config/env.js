import { z } from 'zod'

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  FRONTEND_URL: z.string().trim().default('http://localhost:5173').refine((value) => value.split(',').every((entry) => {
    try {
      const origin = entry.trim().replace(/\/$/, '')
      const parsed = new URL(origin)
      return ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === origin
    } catch { return false }
  }), 'FRONTEND_URL must contain one or more comma-separated HTTP(S) origins'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  COOKIE_SECURE: z.stringbool().default(false),
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
  RATE_LIMIT_MEMORY_FALLBACK: z.stringbool().default(false),
  RATE_LIMIT_GENERAL_PER_MINUTE: z.coerce.number().int().min(10).default(120),
  RATE_LIMIT_LOGIN_PER_WINDOW: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_LOGIN_IP_PER_WINDOW: z.coerce.number().int().min(1).default(20),
  RATE_LIMIT_SIGNUP_PER_HOUR: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_SIGNUP_IP_PER_HOUR: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_RECOVERY_PER_HOUR: z.coerce.number().int().min(1).default(3),
  RATE_LIMIT_PASSWORD_RESET_PER_HOUR: z.coerce.number().int().min(1).default(3),
  RATE_LIMIT_PASSWORD_RESET_IP_PER_HOUR: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_PASSWORD_RESET_CONFIRM_PER_HOUR: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_EMAIL_VERIFICATION_PER_HOUR: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_EMAIL_VERIFICATION_IP_PER_HOUR: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_REFRESH_PER_MINUTE: z.coerce.number().int().min(1).default(60),
  RATE_LIMIT_SEARCH_PER_MINUTE: z.coerce.number().int().min(1).default(30),
  TMDB_API_KEY: z.string().trim().optional().default(''),
  TMDB_ACCESS_TOKEN: z.string().trim().optional(),
  TMDB_API_READ_ACCESS_TOKEN: z.string().trim().optional().default(''),
  TMDB_BASE_URL: z.string().url().optional(),
  TMDB_API_BASE_URL: z.string().url().default('https://api.themoviedb.org/3'),
  TMDB_IMAGE_BASE_URL: z.string().url().default('https://image.tmdb.org/t/p'),
  TMDB_CACHE_CATALOG_SECONDS: z.coerce.number().int().min(30).max(86400).default(300),
  TMDB_CACHE_DETAIL_SECONDS: z.coerce.number().int().min(30).max(86400).default(3600),
  TMDB_CACHE_VIDEO_SECONDS: z.coerce.number().int().min(30).max(86400).default(21600),
  TMDB_CACHE_GENRE_SECONDS: z.coerce.number().int().min(30).max(604800).default(86400),
  TMDB_CACHE_SEARCH_SECONDS: z.coerce.number().int().min(30).max(86400).default(120),
  TMDB_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
  MEDIA_ALLOWED_HOSTS: z.string().optional().default(''),
  VIDEO_PROVIDER_MODULE: z.string().trim().max(2048).optional().default(''),
  UPLOAD_MAX_BYTES: z.coerce.number().int().min(1024).max(100 * 1024 * 1024).default(10 * 1024 * 1024),
  WATCH_HISTORY_RETENTION_DAYS: z.coerce.number().int().min(0).max(3650).default(0),
  EMAIL_HOST: z.string().optional().default(''),
  MEDIA_OUTPUT_DIR: z.string().optional().default('./data/transcoded'),
  MEDIA_CDN_BASE_URL: z.string().url().optional().or(z.literal('')).default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  RESEND_FROM: z.string().optional().default(''),
  EMAIL_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  EMAIL_USER: z.string().optional().default(''),
  EMAIL_PASSWORD: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('Cineverse <no-reply@example.invalid>'),
  AVATAR_STORAGE_DIR: z.string().default('./data/avatars'),
  STORAGE_ENDPOINT: z.string().optional().default(''),
  STORAGE_REGION: z.string().default('auto'),
  STORAGE_BUCKET: z.string().optional().default(''),
  STORAGE_ACCESS_KEY: z.string().optional().default(''),
  STORAGE_SECRET_KEY: z.string().optional().default(''),
  STORAGE_PUBLIC_URL: z.string().optional().default(''),
  ADMIN_BOOTSTRAP_EMAIL: z.string().email().optional().or(z.literal('')),
  ADMIN_BOOTSTRAP_PASSWORD: z.string().optional().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
})

export function loadConfig(source = process.env) {
  const result = schema.safeParse(source)
  if (!result.success) {
    const message = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
    throw new Error(`Invalid backend configuration: ${message}`)
  }
  const config = result.data
  if (config.TMDB_BASE_URL) config.TMDB_API_BASE_URL = config.TMDB_BASE_URL
  if (config.TMDB_ACCESS_TOKEN) config.TMDB_API_READ_ACCESS_TOKEN = config.TMDB_ACCESS_TOKEN
  if (config.NODE_ENV === 'production' && !config.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE must be true in production')
  }
  if (config.COOKIE_SAME_SITE === 'none' && !config.COOKIE_SECURE) throw new Error('COOKIE_SECURE must be true when COOKIE_SAME_SITE=none')
  if (config.NODE_ENV === 'production' && config.RATE_LIMIT_MEMORY_FALLBACK) {
    throw new Error('In-memory rate-limit fallback cannot be enabled in production')
  }
  return config
}

