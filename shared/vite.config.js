import { fileURLToPath } from 'node:url'

const entries = {
  auth: 'AuthContext.jsx',
  api: 'apiClient.js',
  request: 'request.js',
  'auth-repository': 'authRepository.js',
  'admin-repository': 'adminRepository.js',
  media: 'safeMediaUrl.js',
}

export const sharedAliases = Object.entries(entries).map(([name, file]) => ({
  find: '@cineverse/shared/' + name,
  replacement: fileURLToPath(new URL('./src/' + file, import.meta.url)),
}))
