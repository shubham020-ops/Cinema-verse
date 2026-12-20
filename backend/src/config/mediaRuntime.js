import { z } from 'zod'

const mediaRuntime = z.object({
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  MEDIA_OUTPUT_DIR: z.string().default('./data/transcoded'),
  MEDIA_CDN_BASE_URL: z.string().url().optional().or(z.literal('')).default(''),
  STORAGE_ENDPOINT: z.string().optional().default(''),
  STORAGE_REGION: z.string().default('auto'),
  STORAGE_BUCKET: z.string().optional().default(''),
  STORAGE_ACCESS_KEY: z.string().optional().default(''),
  STORAGE_SECRET_KEY: z.string().optional().default(''),
})

export function loadMediaConfig() {
  return mediaRuntime.parse(process.env)
}
