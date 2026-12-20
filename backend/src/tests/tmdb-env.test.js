import { describe, expect, it } from 'vitest'
import { loadConfig } from '../config/env.js'

describe('TMDB configuration', () => {
  it('accepts TMDB_BASE_URL while preserving the existing API base setting', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/cineverse',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      JWT_REFRESH_SECRET: 'b'.repeat(40),
      TMDB_BASE_URL: 'https://api.themoviedb.org/3',
      TMDB_ACCESS_TOKEN: 'read-token',
    })
    expect(config.TMDB_API_BASE_URL).toBe('https://api.themoviedb.org/3')
    expect(config.TMDB_API_READ_ACCESS_TOKEN).toBe('read-token')
  })
})
