const groups = {
  Authentication: {
    '/auth/csrf': ['get'], '/auth/register': ['post'], '/auth/signup': ['post'], '/auth/login': ['post'], '/auth/admin/login': ['post'],
    '/auth/logout': ['post'], '/auth/logout-all': ['post'], '/auth/refresh': ['post'], '/auth/forgot-password': ['post'],
    '/auth/reset-password': ['post'], '/auth/verify-email': ['post'], '/auth/verify-email/send': ['post'], '/auth/verify-email/request': ['post'], '/auth/me': ['get'], '/auth/sessions': ['get'], '/auth/sessions/{id}': ['delete'],
  },
  Users: { '/users/me': ['get', 'patch', 'delete'], '/users/me/password': ['patch'], '/users/me/avatar': ['get', 'delete'], '/users/me/avatar/upload-url': ['post'] },
  Catalog: {
    '/movies': ['get'], '/movies/{id}': ['get'], '/movies/featured': ['get'], '/movies/trending': ['get'], '/movies/popular': ['get'],
    '/movies/top-rated': ['get'], '/movies/upcoming': ['get'], '/movies/search': ['get'], '/movies/{id}/playback': ['get'],
    '/titles': ['get'], '/titles/{id}': ['get'], '/titles/featured': ['get'], '/titles/trending': ['get'], '/titles/popular': ['get'], '/titles/top-rated': ['get'], '/titles/upcoming': ['get'], '/titles/search': ['get'],
    '/series': ['get'], '/series/{id}': ['get'], '/series/{id}/seasons': ['get'], '/series/{id}/seasons/{seasonNumber}/episodes': ['get'],
    '/titles/{id}/seasons': ['get'], '/titles/{id}/seasons/{seasonNumber}/episodes': ['get'],
    '/genres': ['get'], '/genres/{id}': ['get'], '/genres/{id}/movies': ['get'], '/genres/{slug}/titles': ['get'], '/recommendations': ['get'], '/people/popular': ['get'], '/catalog/filters': ['get'], '/search/trending': ['get'],
  },
  Account: {
    '/watchlist': ['get', 'post'], '/watchlist/{movieId}': ['delete'], '/me/watchlist': ['get', 'post'], '/me/watchlist/{movieId}': ['delete'], '/history': ['get', 'post', 'delete'], '/history/{id}': ['patch', 'delete'],
    '/movies/{id}/reviews': ['get', 'post'], '/titles/{id}/reviews': ['get', 'post'], '/reviews/{id}': ['patch', 'delete'], '/notifications': ['get'], '/notifications/{id}/read': ['patch', 'put'], '/notifications/read-all': ['patch'],
  },
  Administration: {
    '/admin/dashboard': ['get'], '/admin/users': ['get'], '/admin/users/{id}/status': ['patch'], '/admin/movies': ['get', 'post'],
    '/admin/movies/{id}': ['patch', 'delete'], '/admin/movies/import': ['post'], '/admin/titles': ['get', 'post'], '/admin/titles/{id}': ['put', 'delete'],
    '/admin/import/search': ['post'], '/admin/import/preview/{mediaType}/{tmdbId}': ['get'], '/admin/import': ['post'], '/admin/import-jobs': ['get'], '/admin/import-jobs/{id}': ['get'], '/admin/audit-logs': ['get'], '/admin/media/upload-url': ['post'],
  },
  Contact: { '/contact': ['post'] },
}

function summary(path, method) {
  const item = path.split('/').filter(Boolean).at(-1) || 'health'
  const readable = item.replace(/[{}]/g, '').replace(/-/g, ' ')
  return `${method.toUpperCase()} ${readable}`
}

const paths = Object.fromEntries(Object.entries(groups).flatMap(([tag, items]) => Object.entries(items).map(([path, methods]) => [path,
  Object.fromEntries(methods.map((method) => [method, {
    tags: [tag], summary: summary(path, method),
    ...(path.startsWith('/admin') || path.startsWith('/users') || path.includes('watchlist') || path.includes('history') || path.includes('notifications') || path.endsWith('/playback') || ['/auth/sessions', '/auth/sessions/{id}'].includes(path) || path.includes('/reviews') && method !== 'get' ? { security: [{ cookieAuth: [] }] } : {}),
    responses: { '200': { description: 'Request completed.' }, '400': { description: 'Request could not be validated.' }, '401': { description: 'Sign in required.' }, '403': { description: 'Permission denied.' }, '429': { description: 'Rate limit reached.' }, '500': { description: 'Internal request error.' } },
  }]))
])))

export const openapi = {
  openapi: '3.1.0',
  info: { title: 'Cineverse API', version: '1.0.0', description: 'Cookie-authenticated Cineverse OTT metadata and account API. Video delivery is provided by a separately configured licensed provider.' },
  servers: [{ url: '/api/v1' }],
  components: { securitySchemes: { cookieAuth: { type: 'apiKey', in: 'cookie', name: 'cv_access' }, bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  paths: {
    ...paths,
    '/health': { get: { tags: ['Health'], summary: 'Liveness', responses: { '200': { description: 'The API process is alive.' } } } },
    '/health/ready': { get: { tags: ['Health'], summary: 'Dependency readiness', responses: { '200': { description: 'Database and Redis are ready.' }, '503': { description: 'A required dependency is unavailable.' } } } },
  },
}
