import { randomToken, safeEqual } from '../security/crypto.js'
import { cookieNames, setCsrfCookie } from '../security/cookies.js'
import { failure } from '../http/response.js'

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

export function createCsrfController(config) {
  return {
    issue(req, res) {
      const token = randomToken(24)
      setCsrfCookie(res, config, token)
      return res.json({ success: true, data: { csrfToken: token }, message: 'CSRF token ready.' })
    },
    protect(req, res, next) {
      if (safeMethods.has(req.method)) return next()
      const csrfName = cookieNames(config).csrf
      const cookie = req.cookies?.[csrfName]
      const header = req.get('X-XSRF-TOKEN')
      if (!safeEqual(cookie, header)) return failure(res, 403, 'The security token is missing or invalid. Refresh and try again.', 'CSRF_INVALID')
      next()
    },
  }
}
