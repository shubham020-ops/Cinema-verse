import { apiRequest } from '../api/request'
export const contactRepository = {
  submit(message) { return apiRequest('post', '/contact', { data: message }) },
}
