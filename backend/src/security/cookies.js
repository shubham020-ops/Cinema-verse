export const ACCESS_TTL_MS = 15 * 60 * 1000
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const CSRF_TTL_MS = 2 * 60 * 60 * 1000

export function cookieNames(config) {
  const prefix = config.COOKIE_SECURE && !config.COOKIE_DOMAIN ? '__Host-' : ''
  return { access: `${prefix}cv_access`, refresh: `${prefix}cv_refresh`, csrf: 'XSRF-TOKEN' }
}

function baseCookieOptions(config) {
  return {
    secure: config.COOKIE_SECURE,
    sameSite: config.COOKIE_SAME_SITE || 'lax',
    path: '/',
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
  }
}

export function setAuthCookies(res, config, { accessToken, refreshToken, csrfToken }) {
  const names = cookieNames(config)
  const common = baseCookieOptions(config)
  res.cookie(names.access, accessToken, { ...common, httpOnly: true, maxAge: ACCESS_TTL_MS })
  res.cookie(names.refresh, refreshToken, { ...common, httpOnly: true, maxAge: REFRESH_TTL_MS })
  if (csrfToken) res.cookie(names.csrf, csrfToken, { ...common, httpOnly: false, maxAge: CSRF_TTL_MS })
}

export function setCsrfCookie(res, config, token) {
  const names = cookieNames(config)
  res.cookie(names.csrf, token, { ...baseCookieOptions(config), httpOnly: false, maxAge: CSRF_TTL_MS })
}

export function clearAuthCookies(res, config) {
  const names = cookieNames(config)
  const common = baseCookieOptions(config)
  res.clearCookie(names.access, { ...common, httpOnly: true })
  res.clearCookie(names.refresh, { ...common, httpOnly: true })
  res.clearCookie(names.csrf, { ...common, httpOnly: false })
}
