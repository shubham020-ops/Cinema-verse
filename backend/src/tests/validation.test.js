import { describe, expect, it } from 'vitest'
import { registerSchema } from '../validation/auth.js'
import { adminTitleSchema } from '../validation/catalog.js'
import { assertSafeMediaUrl } from '../security/mediaUrl.js'
import { loadConfig } from '../config/env.js'

describe('request validation and media allowlists', () => {
  it('normalizes an email and strips an attempted role assignment', () => {
    const result = registerSchema.parse({ name: 'Viewer', email: ' Viewer@Example.com ', password: 'a-long-password-123', role: 'SUPER_ADMIN' })
    expect(result.email).toBe('viewer@example.com')
    expect(result).not.toHaveProperty('role')
  })

  it('requires a stronger password at the API boundary', () => {
    expect(registerSchema.safeParse({ name: 'Viewer', email: 'viewer@example.com', password: 'short123' }).success).toBe(false)
  })

  it('rejects a media URL on an unapproved host and accepts a configured HTTPS host', () => {
    const config = { MEDIA_ALLOWED_HOSTS: 'cdn.example.invalid' }
    expect(() => assertSafeMediaUrl('https://127.0.0.1/private', config)).toThrow(/local network/)
    expect(() => assertSafeMediaUrl('https://other.example.invalid/video.m3u8', config)).toThrow(/not allowed/)
    expect(assertSafeMediaUrl('https://cdn.example.invalid/video.m3u8', config)).toBe('https://cdn.example.invalid/video.m3u8')
  })

  it('allows TMDB image URLs but never HTTP or local address images', () => {
    const config = { MEDIA_ALLOWED_HOSTS: '' }
    expect(assertSafeMediaUrl('https://image.tmdb.org/t/p/w500/poster.jpg', config, 'image')).toContain('image.tmdb.org')
    expect(() => assertSafeMediaUrl('http://image.tmdb.org/poster.jpg', config, 'image')).toThrow()
    expect(() => assertSafeMediaUrl('https://localhost/avatar.png', config, 'image')).toThrow()
  })

  it('rejects arbitrary admin fields and supports only allowlisted playback hosts', () => {
    expect(adminTitleSchema.safeParse({ title: 'Feature', role: 'ADMIN' }).success).toBe(false)
    expect(adminTitleSchema.parse({ title: 'Feature', type: 'Movie', status: 'published' }).type).toBe('Movie')
    expect(adminTitleSchema.parse({ title: 'Feature', crew: [{ name: 'Crew member' }] }).crew).toEqual([{ name: 'Crew member', job: 'Crew' }])
    expect(adminTitleSchema.parse({ title: 'Feature', posterUrl: '', backdropUrl: '', streamUrl: '' })).toMatchObject({ posterUrl: '', backdropUrl: '', streamUrl: '' })
    expect(adminTitleSchema.safeParse({ title: 'Feature', posterUrl: 'not a URL' }).success).toBe(false)
  })

  it('validates a comma-separated CORS origin allowlist and rejects insecure production cookies', () => {
    const base = { DATABASE_URL: 'postgresql://user:password@localhost:5432/cineverse', JWT_ACCESS_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40) }
    expect(loadConfig({ ...base, FRONTEND_URL: 'https://watch.example.com,https://admin.example.com' }).FRONTEND_URL).toContain(',')
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/)
  })
})
