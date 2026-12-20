import { z } from 'zod'

const email = z.string().trim().toLowerCase().email().max(320)
const password = z.string().min(12).max(128)

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email,
  password,
})

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) })
export const emailSchema = z.object({ email })
export const tokenSchema = z.object({ token: z.string().min(32).max(256) })
export const resetPasswordSchema = tokenSchema.extend({ password })
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), password })
export const profileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  profile: z.object({
    bio: z.string().max(500).optional(),
    country: z.string().max(100).optional(),
    preferredLanguage: z.string().max(80).optional(),
    preferredGenres: z.array(z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)).max(30).optional(),
    viewingPreferences: z.object({
      autoplay: z.boolean().optional(),
      notifications: z.boolean().optional(),
      subtitles: z.enum(['Off', 'English']).optional(),
    }).passthrough().optional(),
  }).passthrough().optional(),
}).strict()

