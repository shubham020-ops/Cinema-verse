import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient, AUTH_SESSION_EXPIRED_EVENT, resetAuthRefreshState, toApiError } from './apiClient.js'

const originalAdapter = apiClient.defaults.adapter

function response(config, status = 200, data = { success: true }, headers = {}) {
  return { config, data, headers, status, statusText: status === 200 ? 'OK' : 'Error', request: {} }
}

function reject(config, status, headers = {}) {
  const body = { success: false, code: status === 429 ? 'RATE_LIMITED' : 'UNAUTHENTICATED' }
  const result = response(config, status, body, headers)
  throw new AxiosError(`HTTP ${status}`, AxiosError.ERR_BAD_REQUEST, config, null, result)
}

beforeEach(() => resetAuthRefreshState())
afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  resetAuthRefreshState()
})

describe('API authentication refresh flow', () => {
  it('sends cookie credentials and the XSRF header on the API client', () => {
    expect(apiClient.defaults.withCredentials).toBe(true)
    expect(apiClient.defaults.withXSRFToken).toBe(true)
    expect(apiClient.defaults.xsrfCookieName).toBe('XSRF-TOKEN')
    expect(apiClient.defaults.xsrfHeaderName).toBe('X-XSRF-TOKEN')
  })

  it('uses one refresh for simultaneous 401 responses and retries each request once', async () => {
    let refreshes = 0
    apiClient.defaults.adapter = async (config) => {
      if (config.url.includes('/auth/csrf')) return response(config, 200, { success: true, data: { csrfToken: 'csrf' } })
      if (config.url.includes('/auth/refresh')) {
        refreshes += 1
        await new Promise((resolve) => setTimeout(resolve, 5))
        return response(config, 200, { success: true })
      }
      if (!config._retry) reject(config, 401)
      return response(config, 200, { success: true, data: { path: config.url } })
    }

    const results = await Promise.all([
      apiClient.get('/admin/titles'),
      apiClient.get('/admin/dashboard'),
      apiClient.get('/auth/me'),
    ])

    expect(results).toHaveLength(3)
    expect(refreshes).toBe(1)
  })

  it('does not repeat a rate-limited refresh until Retry-After has elapsed', async () => {
    let refreshes = 0
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    apiClient.defaults.adapter = async (config) => {
      if (config.url.includes('/auth/csrf')) return response(config)
      if (config.url.includes('/auth/refresh')) {
        refreshes += 1
        reject(config, 429, { 'retry-after': '120' })
      }
      reject(config, 401)
    }

    await expect(apiClient.get('/admin/titles')).rejects.toMatchObject({ response: { status: 429 } })
    await expect(apiClient.get('/admin/dashboard')).rejects.toMatchObject({ response: { status: 429 } })
    expect(refreshes).toBe(1)

    now.mockRestore()
  })

  it('clears the auth session once on refresh 401 and does not start another refresh loop', async () => {
    let refreshes = 0
    let expiredEvents = 0
    const onExpired = () => { expiredEvents += 1 }
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, onExpired)
    apiClient.defaults.adapter = async (config) => {
      if (config.url.includes('/auth/csrf')) return response(config)
      if (config.url.includes('/auth/refresh')) {
        refreshes += 1
        reject(config, 401)
      }
      reject(config, 401)
    }

    await expect(apiClient.get('/admin/titles')).rejects.toMatchObject({ response: { status: 401 } })
    await expect(apiClient.get('/admin/dashboard')).rejects.toMatchObject({ response: { status: 401 } })
    expect(refreshes).toBe(1)
    expect(expiredEvents).toBe(1)

    window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, onExpired)
  })

  it('surfaces backend validation details for failed Add Title requests', () => {
    const validationError = toApiError({
      response: {
        status: 422,
        data: { success: false, code: 'VALIDATION_ERROR', message: 'Some information needs to be corrected.', details: [{ path: 'posterUrl', message: 'Use an absolute HTTPS URL without embedded credentials.' }] },
        headers: {},
      },
    })
    expect(validationError.message).toContain('posterUrl: Use an absolute HTTPS URL')
    expect(validationError.code).toBe('VALIDATION_ERROR')
    expect(validationError.details[0].path).toBe('posterUrl')

    const mediaError = toApiError({
      response: { status: 422, data: { code: 'MEDIA_HOST_NOT_ALLOWED', message: 'This stream host is not allowed. Configure MEDIA_ALLOWED_HOSTS.' }, headers: {} },
    })
    expect(mediaError.message).toContain('Configure MEDIA_ALLOWED_HOSTS')
  })

  it('preserves authentication errors and explains rate-limit recovery', () => {
    const duplicate = toApiError({
      response: { status: 409, data: { code: 'EMAIL_ALREADY_REGISTERED', message: 'An account with this email already exists.' }, headers: {} },
    })
    expect(duplicate).toMatchObject({ status: 409, code: 'EMAIL_ALREADY_REGISTERED', message: 'An account with this email already exists.' })

    const invalidLogin = toApiError({
      response: { status: 401, data: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' }, headers: {} },
    })
    expect(invalidLogin).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' })

    const limited = toApiError({
      response: {
        status: 429,
        data: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again in 25 seconds.' },
        headers: { 'retry-after': '25', 'x-ratelimit-policy': 'signup', 'x-ratelimit-scope': 'account' },
      },
    })
    expect(limited).toMatchObject({ status: 429, code: 'RATE_LIMITED', rateLimitPolicy: 'signup', rateLimitScope: 'account', retryAfter: '25' })
    expect(limited.message).toContain('25 seconds')
  })})
