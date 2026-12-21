import axios from 'axios'

export const apiBaseUrl = import.meta.env.VITE_API_URL?.trim() || import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:3001/api/v1' : '/api/v1')
export const AUTH_SESSION_EXPIRED_EVENT = 'cineverse:session-expired'

export const apiClient = axios.create({
  baseURL: apiBaseUrl || undefined,
  timeout: 10000,
  withCredentials: true,
  withXSRFToken: true,
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
})

let csrfBootstrap
let refreshRequest
let refreshBlockedUntil = 0
let lastRefreshError
let invalidSession = false
let refreshFailureDelay = 1000
let authGeneration = 0

function requestPath(url = '') {
  try {
    const base = apiBaseUrl || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
    return new URL(url, base).pathname
  } catch {
    return String(url).split('?')[0]
  }
}

function isAuthAction(url) {
  return /\/auth\/(?:login|register|signup|refresh|logout(?:-all)?|forgot-password|reset-password|verify-email(?:\/(?:send|request))?)(?:\/|$)/.test(requestPath(url))
}

function isSessionEstablishingAction(url) {
  return /\/auth\/(?:login|register|signup)$/.test(requestPath(url))
}

function isSessionClearingAction(url) {
  return /\/auth\/(?:logout(?:-all)?|reset-password)$/.test(requestPath(url))
}

function emitSessionExpired() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new window.CustomEvent(AUTH_SESSION_EXPIRED_EVENT))
  }
}

function retryAfterMs(error) {
  const value = error?.response?.headers?.['retry-after']
  if (value === undefined) return 1000
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(1000, Math.min(60 * 60 * 1000, seconds * 1000))
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return 1000
  return Math.max(1000, Math.min(60 * 60 * 1000, timestamp - Date.now()))
}

export function resetAuthRefreshState() {
  invalidSession = false
  refreshBlockedUntil = 0
  lastRefreshError = undefined
  refreshFailureDelay = 1000
  authGeneration += 1
}

apiClient.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toLowerCase()
  const changesState = !['get', 'head', 'options'].includes(method)
  if (config._authGeneration === undefined && !config._skipAuthRefresh) config._authGeneration = authGeneration
  if (changesState && !config._skipCsrfBootstrap && !String(config.url || '').includes('/auth/csrf')) {
    csrfBootstrap ||= apiClient.get('/auth/csrf', { _skipCsrfBootstrap: true }).finally(() => { csrfBootstrap = null })
    await csrfBootstrap
  }
  return config
})

apiClient.interceptors.response.use((response) => {
  if (isSessionEstablishingAction(response.config?.url) || isSessionClearingAction(response.config?.url)) {
    resetAuthRefreshState()
  }
  return response
}, async (error) => {
  const original = error.config
  const path = String(original?.url || '')
  if (error.response?.status !== 401 || !original || original._skipAuthRefresh || isAuthAction(path) || !apiBaseUrl) throw error

  if (original._retry) throw error
  original._retry = true

  // Other requests may have completed a refresh after this request was sent.
  // Reuse that new cookie pair instead of rotating the refresh token again.
  if (Number.isInteger(original._authGeneration) && original._authGeneration < authGeneration) {
    original._authGeneration = authGeneration
    return apiClient(original)
  }

  if (invalidSession || Date.now() < refreshBlockedUntil) throw lastRefreshError || error

  if (!refreshRequest) {
    const generationAtStart = authGeneration
    const pendingRefresh = apiClient.post('/auth/refresh', {}, { _skipAuthRefresh: true })
      .then((response) => {
        if (generationAtStart === authGeneration) {
          refreshBlockedUntil = 0
          lastRefreshError = undefined
          refreshFailureDelay = 1000
          authGeneration += 1
        }
        return response
      })
      .catch((refreshError) => {
        if (generationAtStart === authGeneration) {
          lastRefreshError = refreshError
          if (refreshError.response?.status === 401) {
            invalidSession = true
            emitSessionExpired()
          } else if (refreshError.response?.status === 429) {
            refreshBlockedUntil = Date.now() + retryAfterMs(refreshError)
          } else {
            refreshBlockedUntil = Date.now() + refreshFailureDelay
            refreshFailureDelay = Math.min(refreshFailureDelay * 2, 60_000)
          }
        }
        throw refreshError
      })
    refreshRequest = pendingRefresh.finally(() => { refreshRequest = null })
  }

  await refreshRequest
  original._authGeneration = authGeneration
  return apiClient(original)
})

export function toApiError(error) {
  const status = error?.response?.status
  const responseData = error?.response?.data
  const validationDetails = Array.isArray(responseData?.details) ? responseData.details : []
  const validationSummary = status === 422
    ? validationDetails.slice(0, 3).map(({ path, message }) => [path, message].filter(Boolean).join(': ')).filter(Boolean).join(' · ')
    : ''
  const retryAfter = error?.response?.headers?.['retry-after']
  const retryWait = retryAfter ? ' Try again in ' + Math.ceil(retryAfterMs(error) / 1000) + ' seconds.' : ''
  const rateLimitMessage = typeof responseData?.message === 'string' ? responseData.message : 'Too many requests. Please try again later.'
  const rateLimitMessageWithWait = /try again in \d+ seconds/i.test(rateLimitMessage) ? rateLimitMessage : rateLimitMessage + retryWait
  const message = !error?.response
    ? 'Can’t reach the Cineverse API. Check VITE_API_BASE_URL and confirm the backend is running.'
    : status === 401 ? responseData?.code === 'INVALID_CREDENTIALS' && typeof responseData.message === 'string' ? responseData.message : 'Please sign in to continue.'
      : status === 403 ? 'Your account does not have permission for this action.'
        : status === 404 ? 'The requested record could not be found.'
          : status === 409 ? (typeof responseData?.message === 'string' ? responseData.message : 'The account details conflict with an existing record.')
          : status === 422 ? [typeof responseData?.message === 'string' ? responseData.message : 'Some information needs to be corrected.', validationSummary].filter(Boolean).join(' ')
            : status === 429 ? rateLimitMessageWithWait
              : 'The request could not be completed. Please try again.'
  return {
    success: false,
    data: null,
    message,
    ...(status ? { status } : {}),
    ...(typeof responseData?.code === 'string' ? { code: responseData.code } : {}),
    ...(validationDetails.length ? { details: validationDetails } : {}),
    ...(retryAfter ? { retryAfter } : {}),
    ...(error?.response?.headers?.['x-ratelimit-policy'] ? { rateLimitPolicy: error.response.headers['x-ratelimit-policy'] } : {}),
    ...(error?.response?.headers?.['x-ratelimit-scope'] ? { rateLimitScope: error.response.headers['x-ratelimit-scope'] } : {}),
  }
}

export function missingApiConfiguration() {
  return { success: false, data: null, message: 'Backend API URL is not configured. Add VITE_API_BASE_URL to .env after starting your backend.' }
}
