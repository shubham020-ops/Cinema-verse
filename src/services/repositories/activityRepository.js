import { apiRequest } from '../api/request'

let sessionId
function makeSessionId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  if (!globalThis.crypto?.getRandomValues) return ''
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
function getSessionId() {
  if (sessionId) return sessionId
  try { sessionId = window.sessionStorage.getItem('cineverse:activity-session') } catch { /* storage may be unavailable */ }
  if (!sessionId) {
    sessionId = makeSessionId()
    try { window.sessionStorage.setItem('cineverse:activity-session', sessionId) } catch { /* keep the in-memory session */ }
  }
  return sessionId
}

export function trackActivity(movieId, kind, progressSeconds) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(movieId || '')) return
  const session = getSessionId()
  if (!session) return
  void apiRequest('post', '/activity', { data: { movieId, kind, sessionId: session, ...(progressSeconds == null ? {} : { progressSeconds }) } })
}

export const favoritesRepository = {
  get(id) { return apiRequest('get', `/favorites/${encodeURIComponent(id)}`) },
  add(movieId) { return apiRequest('post', '/favorites', { data: { movieId } }) },
  remove(id) { return apiRequest('delete', `/favorites/${encodeURIComponent(id)}`) },
}
