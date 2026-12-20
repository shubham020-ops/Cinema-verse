import { createHash } from 'node:crypto'
import { failure } from '../http/response.js'

const incrementScript = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  ttl = tonumber(ARGV[1])
  redis.call('PEXPIRE', KEYS[1], ttl)
end
return { count, ttl }
`

const localWindows = new Map()

function digest(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 32)
}

function inMemoryIncrement(key, now, windowMs) {
  const prior = localWindows.get(key)
  const current = !prior || prior.expiresAt <= now ? { count: 1, expiresAt: now + windowMs } : { ...prior, count: prior.count + 1 }
  localWindows.set(key, current)
  return [current.count, current.expiresAt - now]
}

function blockedIndices(results, identifiers) {
  return results.flatMap(([count], index) => Number(count) > identifiers[index].max ? [index] : [])
}

function setLimitScope(res, indices) {
  res.set('X-RateLimit-Scope', indices.map((index) => index === 0 ? 'ip' : 'account').join(','))
}

export function createRateLimiter({ redis, config, logger, policy }) {
  return async function distributedRateLimit(req, res, next) {
    res.set('X-RateLimit-Policy', policy.name)
    const identifiers = [{ value: req.ip || req.socket.remoteAddress || 'unknown', max: policy.max }]
    if (policy.account && typeof req.body?.email === 'string') {
      identifiers.push({ value: `account:${req.body.email.trim().toLowerCase()}`, max: policy.accountMax ?? policy.max })
    }
    const keys = identifiers.map(({ value }) => `cineverse:rate:${policy.name}:${digest(value)}`)

    try {
      let results
      if (redis?.status === 'ready') {
        results = await Promise.all(keys.map((key) => redis.eval(incrementScript, 1, key, policy.windowMs)))
      } else if (config.RATE_LIMIT_MEMORY_FALLBACK && config.NODE_ENV !== 'production') {
        results = keys.map((key) => inMemoryIncrement(key, Date.now(), policy.windowMs))
      } else {
        throw new Error('Distributed rate limit store is unavailable')
      }
      const blocked = blockedIndices(results, identifiers)
      if (blocked.length) {
        setLimitScope(res, blocked)
        const retrySeconds = Math.max(1, Math.ceil(Number(results[blocked[0]][1]) / 1000))
        logger?.warn?.({ policy: policy.name, retryAfterSeconds: retrySeconds }, 'Request rate limited')
        res.set('Retry-After', String(retrySeconds))
        return failure(res, 429, 'Too many requests. Please try again in ' + retrySeconds + ' seconds.', 'RATE_LIMITED')
      }
      next()
    } catch (error) {
      logger?.error({ err: { code: error.code, message: error.message }, policy: policy.name }, 'Rate limit check failed')
      if (config.RATE_LIMIT_MEMORY_FALLBACK && config.NODE_ENV !== 'production') {
        const fallbackResults = keys.map((key) => inMemoryIncrement(key, Date.now(), policy.windowMs))
        const blocked = blockedIndices(fallbackResults, identifiers)
        if (blocked.length) {
          setLimitScope(res, blocked)
          const retrySeconds = Math.max(1, Math.ceil(Number(fallbackResults[blocked[0]][1]) / 1000))
          logger?.warn?.({ policy: policy.name, retryAfterSeconds: retrySeconds }, 'Request rate limited')
          res.set('Retry-After', String(retrySeconds))
          return failure(res, 429, 'Too many requests. Please try again in ' + retrySeconds + ' seconds.', 'RATE_LIMITED')
        }
        return next()
      }
      return failure(res, 503, 'This service is temporarily unavailable. Please retry shortly.', 'RATE_LIMIT_STORE_UNAVAILABLE')
    }
  }
}

export function ratePolicies(config) {
  return {
    general: { name: 'general', windowMs: 60_000, max: config.RATE_LIMIT_GENERAL_PER_MINUTE },
    login: { name: 'login', windowMs: 15 * 60_000, max: config.RATE_LIMIT_LOGIN_IP_PER_WINDOW ?? 20, accountMax: config.RATE_LIMIT_LOGIN_PER_WINDOW ?? 5, account: true },
    signup: { name: 'signup', windowMs: 60 * 60_000, max: config.RATE_LIMIT_SIGNUP_IP_PER_HOUR ?? 10, accountMax: config.RATE_LIMIT_SIGNUP_PER_HOUR ?? 5, account: true },
    passwordReset: { name: 'password-reset-request', windowMs: 60 * 60_000, max: config.RATE_LIMIT_PASSWORD_RESET_IP_PER_HOUR ?? 10, accountMax: config.RATE_LIMIT_PASSWORD_RESET_PER_HOUR ?? config.RATE_LIMIT_RECOVERY_PER_HOUR ?? 3, account: true },
    passwordResetConfirm: { name: 'password-reset-confirm', windowMs: 60 * 60_000, max: config.RATE_LIMIT_PASSWORD_RESET_CONFIRM_PER_HOUR ?? 10 },
    verification: { name: 'email-verification', windowMs: 60 * 60_000, max: config.RATE_LIMIT_EMAIL_VERIFICATION_IP_PER_HOUR ?? 10, accountMax: config.RATE_LIMIT_EMAIL_VERIFICATION_PER_HOUR ?? config.RATE_LIMIT_RECOVERY_PER_HOUR ?? 5, account: true },
    refresh: { name: 'refresh', windowMs: 60_000, max: config.RATE_LIMIT_REFRESH_PER_MINUTE ?? 60 },
    recovery: { name: 'recovery', windowMs: 60 * 60_000, max: config.RATE_LIMIT_RECOVERY_PER_HOUR ?? 3, account: true },
    search: { name: 'search', windowMs: 60_000, max: config.RATE_LIMIT_SEARCH_PER_MINUTE },
    admin: { name: 'admin', windowMs: 60_000, max: 60 },
    import: { name: 'tmdb-import', windowMs: 60_000, max: 10 },
    playback: { name: 'playback', windowMs: 60_000, max: 10 },
    activity: { name: 'content-activity', windowMs: 60_000, max: 120 },
    contact: { name: 'contact', windowMs: 60 * 60_000, max: 5 },
  }
}
