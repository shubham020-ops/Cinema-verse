import { apiRequest } from '../api/request'

export const authRepository = {
  getSession() { return apiRequest('get', '/auth/me') },
  login(credentials) { return apiRequest('post', '/auth/login', { data: credentials }) },
  adminLogin(credentials) { return apiRequest('post', '/auth/admin/login', { data: credentials }) },
  signup(account) { return apiRequest('post', '/auth/signup', { data: account }) },
  requestPasswordReset(email) { return apiRequest('post', '/auth/forgot-password', { data: { email } }) },
  resetPassword(payload) { return apiRequest('post', '/auth/reset-password', { data: payload }) },
  verifyEmail(token) { return apiRequest('post', '/auth/verify-email', { data: { token } }) },
  requestVerification(email) { return apiRequest('post', '/auth/verify-email/send', { data: { email } }) },
  logout() { return apiRequest('post', '/auth/logout') },
}
