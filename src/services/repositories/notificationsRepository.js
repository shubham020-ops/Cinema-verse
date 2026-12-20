import { apiRequest } from '../api/request'
export const notificationsRepository = {
  getAll() { return apiRequest('get', '/notifications') },
  markRead(id) { return apiRequest('put', `/notifications/${encodeURIComponent(id)}/read`) },
  markAllRead() { return apiRequest('patch', '/notifications/read-all') },
}
