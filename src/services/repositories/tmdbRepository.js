import { apiRequest } from '../api/request'

export const tmdbRepository = {
  featuredIndian(signal) { return apiRequest('get', '/auth/featured-movies', { signal, timeout: 60000 }) },
  discover(type, params, signal) { return apiRequest('get', '/catalog/tmdb/' + type, { params, signal }) },
  genres(type, signal) { return apiRequest('get', '/catalog/tmdb/genres/' + type, { signal }) },
  async search(query, type = 'multi', page = 1, signal) {
    const response = await apiRequest('get', '/catalog/tmdb/search', { params: { query, type, page }, signal })
    if (response.code !== 'TMDB_NOT_CONFIGURED') return response
    const paths = type === 'multi' ? ['/movies', '/series'] : [type === 'tv' ? '/series' : '/movies']
    const local = await Promise.all(paths.map((path) => apiRequest('get', path, { params: { q: query, page, limit: 20 }, signal })))
    const failed = local.find((result) => !result.success)
    if (failed) return failed
    return { success: true, data: { items: local.flatMap((result) => Array.isArray(result.data) ? result.data : []), totalPages: Math.max(0, ...local.map((result) => result.meta?.pagination?.pages || 0)) } }
  },
  recommended(type, signal, series = false) { return apiRequest('get', '/catalog/tmdb/' + type + '/recommended', { signal, params: series ? { series: true } : undefined, ...(series ? { timeout: 60000 } : {}) }) },
  people(signal) { return apiRequest('get', '/people/indian', { signal, timeout: 60000 }) },
  person(id, part = '', signal) { return apiRequest('get', '/people/' + encodeURIComponent(id) + part, { signal }) },
  season(id, number, episode, signal) {
    const path = '/tv/' + encodeURIComponent(id) + '/seasons/' + encodeURIComponent(number) + (episode === undefined ? '' : '/episodes/' + encodeURIComponent(episode))
    return apiRequest('get', path, { signal })
  },
  detail(type, id, signal) { return apiRequest('get', '/catalog/tmdb/' + type + '/' + id, { signal }) },
  videos(type, id, signal) { return apiRequest('get', '/' + (type === 'tv' ? 'tv' : 'movies') + '/' + encodeURIComponent(id) + '/videos', { signal }) },
}

export function titlePath(item) {
  return item?.source === 'tmdb' ? '/catalog/' + item.mediaType + '/' + item.tmdbId : '/movie/' + item.id
}




