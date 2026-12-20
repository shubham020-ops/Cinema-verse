export function publicResponseCache({ redis, logger, ttlSeconds = 30 }) {
  const inFlight = new Map()
  return async (req, res, next) => {
    if (req.method !== 'GET' || !redis || redis.status !== 'ready') return next()
    const key = `cineverse:public:${req.originalUrl}`
    try {
      const value = await redis.get(key)
      if (value) {
        res.set('X-Cache', 'HIT')
        res.set('Cache-Control', `public, max-age=${Math.min(ttlSeconds, 60)}`)
        return res.type('json').send(value)
      }
    } catch (error) {
      logger?.warn({ code: error.code }, 'Public cache read failed')
    }
    const pending = inFlight.get(key)
    if (pending) {
      const serialized = await pending
      if (serialized && !res.destroyed) {
        res.set('X-Cache', 'COALESCED')
        res.set('Cache-Control', `public, max-age=${Math.min(ttlSeconds, 60)}`)
        return res.type('json').send(serialized)
      }
      return next()
    }
    let resolvePending
    const response = new Promise((resolve) => { resolvePending = resolve })
    inFlight.set(key, response)
    let handled = false
    const release = () => {
      if (inFlight.get(key) === response) inFlight.delete(key)
    }
    const abandon = () => {
      if (handled) return
      handled = true
      resolvePending(null)
      release()
    }
    res.once('close', abandon)
    res.once('finish', abandon)
    const send = res.json.bind(res)
    res.json = (body) => {
      if (res.statusCode < 400 && body?.success) {
        const serialized = JSON.stringify(body)
        handled = true
        resolvePending(serialized)
        void redis.set(key, serialized, 'EX', ttlSeconds)
          .catch((error) => logger?.warn({ code: error.code }, 'Public cache write failed'))
          .finally(release)
        res.set('X-Cache', 'MISS')
        res.set('Cache-Control', `public, max-age=${Math.min(ttlSeconds, 60)}`)
      } else abandon()
      return send(body)
    }
    next()
  }
}
