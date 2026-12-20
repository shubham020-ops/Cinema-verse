import { apiRequest } from '../api/request'

export const adminRepository = {
  getTitles(params = {}) { return apiRequest('get', '/admin/titles', { params }) },
  createTitle(payload) { return apiRequest('post', '/admin/titles', { data: payload }) },
  updateTitle(id, payload) { return apiRequest('put', `/admin/titles/${encodeURIComponent(id)}`, { data: payload }) },
  deleteTitle(id) { return apiRequest('delete', `/admin/titles/${encodeURIComponent(id)}`) },
  getUsers(params = {}) { return apiRequest('get', '/admin/users', { params }) },
  setUserStatus(id, status) { return apiRequest('patch', `/admin/users/${encodeURIComponent(id)}/status`, { data: { status } }) },
  searchTMDB(query, mediaType = 'movie') { return apiRequest('post', '/admin/import/search', { data: { query, mediaType } }) },
  previewTMDB(tmdbId, mediaType = 'movie') { return apiRequest('get', `/admin/import/preview/${mediaType}/${encodeURIComponent(tmdbId)}`) },
  getCategories() { return apiRequest('get', '/admin/categories') },
  importTMDB(tmdbId, mediaType = 'movie', categoryIds = []) { return apiRequest('post', '/admin/movies/import', { data: { tmdbId, mediaType, categoryIds } }) },
  getImportJobs(params = {}) { return apiRequest('get', '/admin/import-jobs', { params }) },
  getImportJob(id) { return apiRequest('get', '/admin/import-jobs/' + encodeURIComponent(id)) },
}
