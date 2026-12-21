import { apiBaseUrl, apiClient, missingApiConfiguration, toApiError } from './apiClient.js'

export async function apiRequest(method, path, options = {}) {
  if (!apiBaseUrl) return missingApiConfiguration()
  try {
    const response = await apiClient.request({ method, url: path, params: options.params, data: options.data, signal: options.signal, headers: options.headers, ...(options.timeout ? { timeout: options.timeout } : {}) })
    const payload = response.data
    if (payload && typeof payload === 'object' && typeof payload.success === 'boolean') {
      return { success: payload.success, data: payload.data ?? null, message: payload.message || 'Request completed.', ...(payload.meta ? { meta: payload.meta } : {}) }
    }
    return { success: true, data: payload ?? null, message: 'Request completed.' }
  } catch (error) {
    return toApiError(error)
  }
}


