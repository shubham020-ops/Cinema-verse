export const rolePermissions = Object.freeze({
  GUEST: ['catalog:read'],
  USER: ['catalog:read', 'profile:read', 'profile:write', 'watchlist:write', 'history:write', 'review:write'],
  MODERATOR: ['catalog:read', 'review:moderate'],
  ADMIN: ['catalog:read', 'catalog:write', 'tmdb:import', 'media:upload', 'user:manage', 'audit:read', 'dashboard:read'],
  SUPER_ADMIN: ['catalog:read', 'catalog:write', 'tmdb:import', 'media:upload', 'user:manage', 'audit:read', 'dashboard:read', 'roles:manage'],
})
