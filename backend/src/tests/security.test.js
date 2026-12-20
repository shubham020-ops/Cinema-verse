import { describe, expect, it, vi } from 'vitest'
import { createRateLimiter, ratePolicies } from '../security/rateLimit.js'
import { safeEqual, sha256 } from '../security/crypto.js'

function responseRecorder() {
  return {
    headers: {}, statusCode: 200, body: null,
    set(name, value) { this.headers[name] = value; return this },
    status(value) { this.statusCode = value; return this },
    json(body) { this.body = body; return this },
  }
}

describe('security primitives', () => {
  it('compares CSRF values without accepting unequal tokens', () => {
    expect(safeEqual('csrf-token', 'csrf-token')).toBe(true)
    expect(safeEqual('csrf-token', 'different')).toBe(false)
    expect(safeEqual(undefined, 'csrf-token')).toBe(false)
  })

  it('limits requests by both IP and normalized account identifier', async () => {
    const counts = new Map()
    const redis = {
      status: 'ready',
      async eval(_script, _keys, key, _window) {
        const count = (counts.get(key) || 0) + 1
        counts.set(key, count)
        return [count, 60_000]
      },
    }
    const config = { NODE_ENV: 'test', RATE_LIMIT_MEMORY_FALLBACK: false, JWT_REFRESH_SECRET: 'x'.repeat(40) }
    const logger = { error: vi.fn() }
    const middleware = createRateLimiter({ redis, config, logger, policy: ratePolicies({ ...config, RATE_LIMIT_GENERAL_PER_MINUTE: 10, RATE_LIMIT_LOGIN_PER_WINDOW: 1, RATE_LIMIT_SIGNUP_PER_HOUR: 1, RATE_LIMIT_RECOVERY_PER_HOUR: 1, RATE_LIMIT_SEARCH_PER_MINUTE: 1 }).login })
    const makeRequest = (email) => ({ ip: '203.0.113.12', body: { email }, socket: { remoteAddress: '203.0.113.12' } })

    const firstResponse = responseRecorder()
    const firstNext = vi.fn()
    await middleware(makeRequest(' Viewer@Example.com '), firstResponse, firstNext)
    expect(firstNext).toHaveBeenCalledOnce()

    const secondResponse = responseRecorder()
    const secondNext = vi.fn()
    await middleware(makeRequest('viewer@example.com'), secondResponse, secondNext)
    expect(secondResponse.statusCode).toBe(429)
    expect(secondResponse.headers['Retry-After']).toBe('60')
    expect(secondResponse.body.code).toBe('RATE_LIMITED')
  })

  it('fails closed when a distributed limiter is unavailable on sensitive routes', async () => {
    const middleware = createRateLimiter({
      redis: { status: 'end' },
      config: { NODE_ENV: 'production', RATE_LIMIT_MEMORY_FALLBACK: false },
      logger: { error: vi.fn() },
      policy: { name: 'login', max: 5, windowMs: 60_000, account: true },
    })
    const res = responseRecorder()
    const next = vi.fn()
    await middleware({ ip: '203.0.113.8', body: { email: 'user@example.com' } }, res, next)
    expect(res.statusCode).toBe(503)
    expect(res.body.code).toBe('RATE_LIMIT_STORE_UNAVAILABLE')
    expect(next).not.toHaveBeenCalled()
  })

  it('uses SHA-256 hashes for stored refresh credentials', () => {
    expect(sha256('refresh-token')).toMatch(/^[a-f0-9]{64}$/)
    expect(sha256('refresh-token')).not.toBe('refresh-token')
  })

  it('blocks signup attempts at the configured limit and permits signup after the Redis window expires', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T12:00:00.000Z'))
    try {
      const counts = new Map()
      const redis = {
        status: 'ready',
        async eval(_script, _keyCount, key, windowMs) {
          const now = Date.now()
          const prior = counts.get(key)
          const entry = !prior || prior.expiresAt <= now
            ? { count: 1, expiresAt: now + Number(windowMs) }
            : { count: prior.count + 1, expiresAt: prior.expiresAt }
          counts.set(key, entry)
          return [entry.count, entry.expiresAt - now]
        },
      }
      const config = { NODE_ENV: 'test', RATE_LIMIT_MEMORY_FALLBACK: false, RATE_LIMIT_GENERAL_PER_MINUTE: 120, RATE_LIMIT_LOGIN_PER_WINDOW: 5, RATE_LIMIT_SIGNUP_PER_HOUR: 2, RATE_LIMIT_RECOVERY_PER_HOUR: 3, RATE_LIMIT_SEARCH_PER_MINUTE: 30 }
      const policy = ratePolicies(config).signup
      const middleware = createRateLimiter({ redis, config, logger: { error: vi.fn(), warn: vi.fn() }, policy })
      const makeRequest = () => ({ ip: '203.0.113.40', body: { email: 'Viewer@Example.com' }, socket: { remoteAddress: '203.0.113.40' } })

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = responseRecorder()
        const next = vi.fn()
        await middleware(makeRequest(), response, next)
        expect(next).toHaveBeenCalledOnce()
        expect(response.headers['X-RateLimit-Policy']).toBe('signup')
      }

      const blockedResponse = responseRecorder()
      const blockedNext = vi.fn()
      await middleware(makeRequest(), blockedResponse, blockedNext)
      expect(blockedResponse.statusCode).toBe(429)
      expect(blockedResponse.body.code).toBe('RATE_LIMITED')
      expect(blockedResponse.headers['X-RateLimit-Policy']).toBe('signup')
      expect(blockedResponse.headers['X-RateLimit-Scope']).toBe('account')
      expect(blockedResponse.headers['Retry-After']).toBe('3600')
      expect(blockedNext).not.toHaveBeenCalled()

      vi.advanceTimersByTime(60 * 60 * 1000 + 1)
      const recoveredResponse = responseRecorder()
      const recoveredNext = vi.fn()
      await middleware(makeRequest(), recoveredResponse, recoveredNext)
      expect(recoveredNext).toHaveBeenCalledOnce()
      expect(recoveredResponse.statusCode).toBe(200)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps password recovery, verification, and refresh on separate policies', () => {
    const policies = ratePolicies({
      RATE_LIMIT_GENERAL_PER_MINUTE: 120, RATE_LIMIT_LOGIN_PER_WINDOW: 5,
      RATE_LIMIT_SIGNUP_PER_HOUR: 5, RATE_LIMIT_RECOVERY_PER_HOUR: 3,
      RATE_LIMIT_PASSWORD_RESET_PER_HOUR: 3, RATE_LIMIT_PASSWORD_RESET_CONFIRM_PER_HOUR: 10,
      RATE_LIMIT_EMAIL_VERIFICATION_PER_HOUR: 5, RATE_LIMIT_REFRESH_PER_MINUTE: 60,
      RATE_LIMIT_SEARCH_PER_MINUTE: 30,
    })
    expect(policies.passwordReset).toMatchObject({ name: 'password-reset-request', windowMs: 3_600_000, max: 10, accountMax: 3, account: true })
    expect(policies.passwordResetConfirm).toMatchObject({ name: 'password-reset-confirm', windowMs: 3_600_000, max: 10 })
    expect(policies.verification).toMatchObject({ name: 'email-verification', windowMs: 3_600_000, max: 10, accountMax: 5, account: true })
    expect(policies.refresh).toMatchObject({ name: 'refresh', windowMs: 60_000, max: 60 })
  })})
