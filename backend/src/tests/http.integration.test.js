import process from 'node:process'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import pino from 'pino'
import { Prisma } from '../generated/prisma/client.js'
import supertest from 'supertest'

process.env.DATABASE_URL ||= 'postgresql://cineverse:test@127.0.0.1:5432/cineverse?schema=public'
process.env.REDIS_URL ||= 'redis://127.0.0.1:6379'

const userId = 'a1251ed5-e54b-4a33-bab2-1c66f7a6e219'
const sessionId = 'fdff8992-0800-4e95-a50f-302859266ac2'
let app
let deletedHistoryWhere
let playbackProvider
let catalogService
let adminRole = 'USER'
let adminCatalogService
let authService

const config = {
  NODE_ENV: 'test', PORT: 3001,
  FRONTEND_URL: 'http://localhost:5173', TRUST_PROXY: 0,
  DATABASE_URL: process.env.DATABASE_URL, REDIS_URL: process.env.REDIS_URL,
  JWT_ACCESS_SECRET: 'test-access-secret-is-not-used-for-the-injected-auth',
  JWT_REFRESH_SECRET: 'test-refresh-secret-is-not-used-for-the-injected-auth',
  COOKIE_DOMAIN: '', COOKIE_SECURE: false, COOKIE_SAME_SITE: 'lax',
  RATE_LIMIT_MEMORY_FALLBACK: false,
  RATE_LIMIT_GENERAL_PER_MINUTE: 120, RATE_LIMIT_LOGIN_PER_WINDOW: 5, RATE_LIMIT_SIGNUP_PER_HOUR: 5,
  RATE_LIMIT_RECOVERY_PER_HOUR: 3, RATE_LIMIT_SEARCH_PER_MINUTE: 30,
  TMDB_API_READ_ACCESS_TOKEN: '', TMDB_API_BASE_URL: 'https://api.themoviedb.org/3', TMDB_IMAGE_BASE_URL: 'https://image.tmdb.org/t/p', TMDB_CONCURRENCY: 2,
  MEDIA_ALLOWED_HOSTS: '', UPLOAD_MAX_BYTES: 10 * 1024 * 1024, EMAIL_HOST: '', EMAIL_USER: '', EMAIL_PASSWORD: '',
  EMAIL_PORT: 587, EMAIL_FROM: 'Cineverse <test@example.invalid>', STORAGE_ENDPOINT: '', STORAGE_REGION: 'auto', STORAGE_BUCKET: '', STORAGE_ACCESS_KEY: '', STORAGE_SECRET_KEY: '', STORAGE_PUBLIC_URL: '',
  WATCH_HISTORY_RETENTION_DAYS: 0, LOG_LEVEL: 'silent',
}

function allow(_req, _res, next) { next() }

beforeAll(async () => {
  const { createApp } = await import('../app.js')
  const prisma = {
    $queryRaw: vi.fn(async () => []),
    user: { findUnique: vi.fn(async () => ({ history: [], favorites: [], watchlist: null })) },
    movie: { findMany: vi.fn(async () => []) },
    watchHistory: { deleteMany: vi.fn(async (args) => { deletedHistoryWhere = args.where; return { count: 0 } }) },
    watchlist: { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => ({ id: 'list-id' })) },
    watchlistItem: { upsert: vi.fn(async () => ({ id: 'entry-id' })) },
    subscription: { findFirst: vi.fn(async () => null) },
  }
  const redis = {
    status: 'ready', ping: vi.fn(async () => 'PONG'),
    eval: vi.fn(async () => [1, 60_000]), get: vi.fn(async () => null), set: vi.fn(async () => 'OK'),
    scan: vi.fn(async () => ['0', []]), del: vi.fn(async () => 0),
  }
  const queue = { add: vi.fn(async () => ({ id: 'job-1' })) }
  playbackProvider = { authorizePlayback: vi.fn() }
  const auth = authService = {
    register: vi.fn(async (input) => ({
      user: { id: userId, email: input.email, name: input.name, roles: ['USER'] },
      accessToken: 'c'.repeat(40),
      refreshToken: sessionId + '.' + 'd'.repeat(43),
    })),    login: vi.fn(async () => ({ user: { id: userId, email: 'viewer@example.com', roles: ['USER'] }, accessToken: 'a'.repeat(40), refreshToken: `${sessionId}.${'r'.repeat(43)}` })),
    refresh: vi.fn(async () => ({ user: { id: userId, email: 'viewer@example.com', roles: ['USER'] }, accessToken: 'b'.repeat(40), refreshToken: `${sessionId}.${'n'.repeat(43)}` })),
    logout: vi.fn(async () => {}), logoutEverywhere: vi.fn(async () => {}),
    emailEnabled: () => false,
  }
  const authMiddleware = {
    optional(req, _res, next) { next() },
    required(req, res, next) { if (req.get('x-test-guest')) return res.status(401).json({ success: false }); req.user = { id: userId, email: 'viewer@example.com', roles: ['USER'], permissions: [] }; req.authSession = { id: sessionId }; next() },
    requireRole(...roles) { return (req, res, next) => {
      req.user = { id: userId, email: 'viewer@example.com', roles: [adminRole], permissions: [] }
      if (roles.includes(adminRole)) return next()
      return res.status(403).json({ success: false, message: 'Forbidden.', code: 'FORBIDDEN' })
    } },
    requirePermission() { return (_req, res) => res.status(403).json({ success: false, message: 'Forbidden.', code: 'FORBIDDEN' }) },
  }
  app = createApp({
    config, prisma, redis,
    logger: pino({ level: 'silent' }),
    queues: { emails: queue, 'tmdb-imports': queue, close: vi.fn() },
    tmdb: {}, auth, authMiddleware,
    catalog: catalogService = {
      list: vi.fn(async () => ({ items: [], pagination: { page: 1, limit: 24, total: 0, pages: 0 } })),
      shelf: vi.fn(async () => []), genres: vi.fn(async () => []), filters: vi.fn(async () => ({})),
      popularPeople: vi.fn(async () => []), recommended: vi.fn(async () => []), trendingSearches: vi.fn(async () => []),
      findById: vi.fn(async () => null), genreTitles: vi.fn(async () => ({ items: [], pagination: {} })),
      addSearchTerm: vi.fn(async () => {}),
    },
    adminCatalog: adminCatalogService = { save: vi.fn(async (input) => ({ id: 'created-title-id', ...input })), queueImport: vi.fn(async () => ({ id: 'job-1', tmdbId: 42, mediaType: 'MOVIE', status: 'QUEUED' })) }, storage: { createUpload: vi.fn() },
    playbackProvider,
    rateLimit: { general: allow, login: allow, signup: allow, passwordReset: allow, passwordResetConfirm: allow, verification: allow, refresh: allow, recovery: allow, search: allow, admin: allow, import: allow, contact: allow },
  })
})

describe('HTTP security integration with controlled service doubles', () => {
  it('requires a session for the homepage and catalog', async () => {
    await supertest(app).get('/api/v1/home').set('x-test-guest', '1').expect(401)
    await supertest(app).get('/api/v1/catalog/tmdb/movie').set('x-test-guest', '1').expect(401)
  })

  it('mounts the homepage route before the 404 handler and returns empty sections', async () => {
    const response = await supertest(app).get('/api/v1/home').expect(200)
    expect(response.body).toMatchObject({ success: true, data: { hero: [], genres: [] } })
    expect(response.body.data.sections.map(({ id, items }) => [id, items])).toEqual([
      ['trending', []], ['recommended', []], ['fan-favorites', []], ['top-10', []],
    ])
  })
  it('rejects state-changing requests without a CSRF token', async () => {
    const response = await supertest(app).post('/api/v1/auth/login').send({ email: 'viewer@example.com', password: 'a-long-password-123' })
    expect(response.status).toBe(403)
    expect(response.body.code).toBe('CSRF_INVALID')
  })

  it('parses and validates catalog query values before calling the service', async () => {
    await supertest(app).get('/api/v1/movies?page=2&limit=5').expect(200)
    expect(catalogService.list).toHaveBeenCalledWith(expect.objectContaining({ page: 2, limit: 5 }), 'MOVIE')
  })

  it('issues a readable CSRF cookie and sets authentication only in HTTP-only cookies', async () => {
    const agent = supertest.agent(app)
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
    const token = csrf.body.data.csrfToken
    expect(csrf.headers['set-cookie'].join(';')).toContain('XSRF-TOKEN=')
    const login = await agent.post('/api/v1/auth/login').set('X-XSRF-TOKEN', token).send({ email: 'viewer@example.com', password: 'a-long-password-123' }).expect(200)
    const cookies = login.headers['set-cookie'].join(';')
    expect(cookies).toContain('cv_access=')
    expect(cookies).toContain('HttpOnly')
    expect(login.body.data.user.id).toBe(userId)
    expect(login.body.data.accessToken).toBeUndefined()
  })

  it('rejects a regular account at the separate admin login endpoint and revokes its temporary session', async () => {
    const agent = supertest.agent(app)
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
    const response = await agent.post('/api/v1/auth/admin/login')
      .set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
      .send({ email: 'viewer@example.com', password: 'a-long-password-123' })
      .expect(403)
    expect(response.body.code).toBe('ADMIN_REQUIRED')
    expect((response.headers['set-cookie'] || []).join(';')).not.toContain('cv_access=')
    expect(authService.logout).toHaveBeenCalledWith(undefined, `${sessionId}.${'r'.repeat(43)}`)
  })

  it('sets an admin session only when the backend confirms an administrator role', async () => {
    authService.login.mockResolvedValueOnce({
      user: { id: userId, email: 'admin@example.com', roles: ['SUPER_ADMIN'] },
      accessToken: 'a'.repeat(40),
      refreshToken: `${sessionId}.${'r'.repeat(43)}`,
    })
    const agent = supertest.agent(app)
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
    const response = await agent.post('/api/v1/auth/admin/login')
      .set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
      .send({ email: 'admin@example.com', password: 'a-long-password-123' })
      .expect(200)
    expect(response.body.data.user.roles).toEqual(['SUPER_ADMIN'])
    expect(response.headers['set-cookie'].join(';')).toContain('cv_access=')
  })

  it('accepts the refresh cookie and rotates HttpOnly auth cookies across the credentialed origin', async () => {
    const agent = supertest.agent(app)
    const origin = 'http://localhost:5173'
    const csrf = await agent.get('/api/v1/auth/csrf').set('Origin', origin).expect(200)
    const login = await agent.post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
      .send({ email: 'viewer@example.com', password: 'a-long-password-123' })
      .expect(200)
    const loginCookies = login.headers['set-cookie']
    const xsrfCookie = loginCookies.find((cookie) => cookie.startsWith('XSRF-TOKEN='))
    const xsrfToken = xsrfCookie.split(';', 1)[0].slice('XSRF-TOKEN='.length)

    const refreshed = await agent.post('/api/v1/auth/refresh')
      .set('Origin', origin)
      .set('X-XSRF-TOKEN', xsrfToken)
      .send({})
      .expect(200)

    expect(authService.refresh).toHaveBeenCalledWith(`${sessionId}.${'r'.repeat(43)}`)
    expect(refreshed.headers['access-control-allow-credentials']).toBe('true')
    expect(refreshed.headers['access-control-expose-headers']).toMatch(/Retry-After/i)
    expect(refreshed.headers['access-control-expose-headers']).toMatch(/X-RateLimit-Scope/i)
    expect(refreshed.headers['set-cookie'].join(';')).toContain('cv_access=')
    expect(refreshed.headers['set-cookie'].join(';')).toContain('HttpOnly')
    expect(refreshed.body.data.accessToken).toBeUndefined()
  })

  it('scopes history deletion to the authenticated user', async () => {
    const agent = supertest.agent(app)
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
    await agent.delete('/api/v1/history/44d95ef5-57fb-4557-8b06-43df73cd6354').set('X-XSRF-TOKEN', csrf.body.data.csrfToken).expect(404)
    expect(deletedHistoryWhere).toEqual({ id: '44d95ef5-57fb-4557-8b06-43df73cd6354', userId })
  })

  it('blocks admin routes before a handler can inspect private data', async () => {
    const response = await supertest(app).get('/api/v1/admin/dashboard').expect(403)
    expect(response.body.code).toBe('FORBIDDEN')
  })

  it('validates TMDB IDs and returns the queued import status to an administrator', async () => {
    adminRole = 'ADMIN'
    try {
      const agent = supertest.agent(app)
      const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
      await agent.post('/api/v1/admin/movies/import').set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
        .send({ tmdbId: -1, mediaType: 'movie' }).expect(422)
      expect(adminCatalogService.queueImport).not.toHaveBeenCalled()
      const response = await agent.post('/api/v1/admin/movies/import').set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
        .send({ tmdbId: 42, mediaType: 'movie', categoryIds: [userId] }).expect(202)
      expect(response.body.data).toMatchObject({ id: 'job-1', tmdbId: 42, status: 'QUEUED' })
      expect(adminCatalogService.queueImport).toHaveBeenCalledWith(42, 'movie', userId, [userId])
    } finally { adminRole = 'USER' }
  })

  it('returns an empty session for a visitor without auth cookies', async () => {
    const response = await supertest(app).get('/api/v1/auth/me').expect(200)
    expect(response.body).toMatchObject({ success: true, data: { user: null } })
  })

  it('allows SUPER_ADMIN to create titles with the Add Title form payload and credentialed CORS', async () => {
    adminRole = 'SUPER_ADMIN'
    const agent = supertest.agent(app)
    const origin = 'http://localhost:5173'
    const csrf = await agent.get('/api/v1/auth/csrf').set('Origin', origin).expect(200)
    expect(csrf.headers['access-control-allow-origin']).toBe(origin)
    expect(csrf.headers['access-control-allow-credentials']).toBe('true')

    const payload = {
      title: 'New Feature', type: 'Movie', year: 2024, duration: 120, rating: 7.5,
      genre: 'Drama, Sci-Fi', description: 'A full description.', director: 'Director Name',
      cast: ['Lead Actor'], crew: [{ name: 'Crew Member' }], language: 'English', country: 'US',
      certification: 'PG-13', quality: '4K', posterUrl: '', backdropUrl: '', streamUrl: '',
      status: 'published', original: true, featured: false, seasons: [],
    }
    const response = await agent.post('/api/v1/admin/titles')
      .set('Origin', origin)
      .set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
      .send(payload)

    expect(adminCatalogService.save).toHaveBeenCalled()
    expect(response.status, JSON.stringify(response.body)).toBe(201)
    expect(response.body.data).toMatchObject({ id: 'created-title-id', title: 'New Feature', year: 2024, cast: ['Lead Actor'] })
    expect(adminCatalogService.save).toHaveBeenCalledWith(expect.objectContaining({ crew: [{ name: 'Crew Member', job: 'Crew' }], featured: false, original: true }), expect.objectContaining({ actorId: userId }))
    adminRole = 'USER'
  })

  it('requires an active subscription before it asks the licensed provider for a stream', async () => {
    catalogService.findById.mockResolvedValue({ id: 'title-id', title: 'Feature', type: 'Movie' })
    const response = await supertest(app).get('/api/v1/movies/title-id/playback').expect(403)
    expect(response.body.code).toBe('SUBSCRIPTION_REQUIRED')
    expect(playbackProvider.authorizePlayback).not.toHaveBeenCalled()
  })

  it('creates an account through signup and returns 201', async () => {
    const agent = supertest.agent(app)
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
    const response = await agent.post('/api/v1/auth/signup')
      .set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
      .send({ name: 'New Viewer', email: ' NewViewer@Example.com ', password: 'a-long-password-123' })
      .expect(201)
    expect(response.body).toMatchObject({ success: true, message: 'Your account is ready.', data: { user: { id: userId, email: 'newviewer@example.com' } } })
    expect(authService.register).toHaveBeenCalledWith(expect.objectContaining({ email: 'newviewer@example.com' }), expect.anything())
  })

  it('returns 409 with a duplicate-email message when signup conflicts with an existing email', async () => {
    authService.register.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002', clientVersion: 'test', meta: { target: ['email'] },
    }))
    const agent = supertest.agent(app)
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
    const response = await agent.post('/api/v1/auth/signup')
      .set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
      .send({ name: 'Existing Viewer', email: 'viewer@example.com', password: 'a-long-password-123' })
      .expect(409)
    expect(response.body).toMatchObject({ success: false, code: 'EMAIL_ALREADY_REGISTERED', message: 'An account with this email already exists.' })
  })

  it('returns 401 for invalid login credentials', async () => {
    authService.login.mockResolvedValueOnce(null)
    const agent = supertest.agent(app)
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200)
    const response = await agent.post('/api/v1/auth/login')
      .set('X-XSRF-TOKEN', csrf.body.data.csrfToken)
      .send({ email: 'viewer@example.com', password: 'incorrect-password' })
      .expect(401)
    expect(response.body).toMatchObject({ success: false, code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' })
  })})

