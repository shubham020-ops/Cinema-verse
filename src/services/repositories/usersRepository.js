import { apiRequest } from '../api/request'

export const usersRepository = {
  getMe() { return apiRequest('get', '/users/me') },
  uploadAvatar(file) { return apiRequest('post', '/users/me/avatar', { data: file, headers: { 'Content-Type': file.type } }) },
  removeAvatar() { return apiRequest('delete', '/users/me/avatar') },
  updateMe(payload) { return apiRequest('patch', '/users/me', { data: payload }) },
  changePassword(payload) { return apiRequest('patch', '/users/me/password', { data: payload }) },
  deleteMe(password) { return apiRequest('delete', '/users/me', { data: { password } }) },
}

