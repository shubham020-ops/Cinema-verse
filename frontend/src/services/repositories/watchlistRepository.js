import { apiRequest } from '../api/request'

export const watchlistRepository = {
  getAll() { return apiRequest('get', '/me/watchlist') },
  add(id) { return apiRequest('post', '/me/watchlist', { data: { titleId: id } }) },
  remove(id) { return apiRequest('delete', `/me/watchlist/${encodeURIComponent(id)}`) },
}
