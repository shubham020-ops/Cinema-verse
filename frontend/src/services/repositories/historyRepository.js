import { apiRequest } from '../api/request'

export const historyRepository = {
  getAll(params = {}) { return apiRequest('get', '/history', { params }) },
  saveProgress(progress) { return apiRequest('post', '/history', { data: progress }) },
  updateProgress(id, progress) { return apiRequest('patch', `/history/${encodeURIComponent(id)}`, { data: progress }) },
  remove(id) { return apiRequest('delete', `/history/${encodeURIComponent(id)}`) },
  clear() { return apiRequest('delete', '/history') },
}
