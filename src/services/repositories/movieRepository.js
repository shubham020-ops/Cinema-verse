import { apiRequest } from '../api/request'

const pendingHomeRequests = new Map()
function singleHomeRequest(key, load) {
  if (!pendingHomeRequests.has(key)) {
    const request = load().finally(() => pendingHomeRequests.delete(key))
    pendingHomeRequests.set(key, request)
  }
  return pendingHomeRequests.get(key)
}

export const movieRepository = {
  getHome(userId) { return singleHomeRequest(`home:${userId || 'guest'}`, () => apiRequest('get', '/home')) },
  getHomeExtras() { return singleHomeRequest('home:extras', () => Promise.all([apiRequest('get', '/people/popular'), apiRequest('get', '/titles/upcoming')])) },
  getAll(filters = {}) { return apiRequest('get', '/titles', { params: filters }) },
  getSeries(filters = {}) { return apiRequest('get', '/series', { params: filters }) },
  getAllTitles(filters = {}) { return apiRequest('get', '/titles', { params: filters }) },
  getById(id) { return apiRequest('get', `/titles/${encodeURIComponent(id)}`) },
  getPlayback(id, episodeId) { return apiRequest('get', `/movies/${encodeURIComponent(id)}/playback`, { params: episodeId ? { episodeId } : {} }) },
  getFeatured() { return apiRequest('get', '/titles/featured') },
  getTrending() { return apiRequest('get', '/titles/trending') },
  getPopular() { return apiRequest('get', '/titles/popular') },
  getRecommended() { return apiRequest('get', '/recommendations') },
  getUpcoming() { return apiRequest('get', '/titles/upcoming') },
  search(query) { return apiRequest('get', '/titles/search', { params: { q: query } }) },
  getByGenre(genre, filters = {}, signal) { return apiRequest('get', `/genres/${encodeURIComponent(genre)}/titles`, { params: filters, signal }) },
  getGenres() { return apiRequest('get', '/genres') },
  getFilterOptions(type) { return apiRequest('get', '/catalog/filters', { params: type ? { type } : {} }) },
  getPopularPeople() { return apiRequest('get', '/people/popular') },
  getTrendingSearches() { return apiRequest('get', '/search/trending') },
}
