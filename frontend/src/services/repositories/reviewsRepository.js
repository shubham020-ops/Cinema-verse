import { apiRequest } from '../api/request'
export const reviewsRepository = {
  getByTitle(id) { return apiRequest('get', `/titles/${encodeURIComponent(id)}/reviews`) },
  save(id, review) { return apiRequest('post', `/titles/${encodeURIComponent(id)}/reviews`, { data: review }) },
  update(id, review) { return apiRequest('patch', `/reviews/${encodeURIComponent(id)}`, { data: review }) },
  remove(id) { return apiRequest('delete', `/reviews/${encodeURIComponent(id)}`) },
}
