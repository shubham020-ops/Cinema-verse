import { jwtVerify } from 'jose'
import { cookieNames } from '../security/cookies.js'
import { failure } from '../http/response.js'

export function createAuthMiddleware({ prisma, config }) {
  const accessKey = new TextEncoder().encode(config.JWT_ACCESS_SECRET)
  const userRolesInclude = { userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } }

  async function resolveUser(req) {
    const names = cookieNames(config)
    const cookieToken = req.cookies?.[names.access]
    const authorization = req.get('authorization')
    const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
    const token = cookieToken || bearerToken
    if (!token) return null
    try {
      const { payload } = await jwtVerify(token, accessKey, { issuer: 'cineverse-api', audience: 'cineverse-web' })
      if (!payload.sub || !payload.sid) return null
      const session = await prisma.userSession.findUnique({
        where: { id: payload.sid },
        include: { user: { include: userRolesInclude } },
      })
      if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date()) return null
      if (session.user.status !== 'ACTIVE' || session.user.deletedAt) return null
      req.authSession = session
      req.user = {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        avatarKey: session.user.avatarKey,
        status: session.user.status,
        isEmailVerified: Boolean(session.user.emailVerifiedAt),
        roles: session.user.userRoles.map(({ role }) => role.name),
        permissions: session.user.userRoles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.key)),
      }
      return req.user
    } catch {
      return null
    }
  }

  return {
    async optional(req, _res, next) {
      await resolveUser(req)
      next()
    },
    async required(req, res, next) {
      if (await resolveUser(req)) return next()
      return failure(res, 401, 'Please sign in to continue.', 'UNAUTHENTICATED')
    },
    requireRole(...roles) {
      return async (req, res, next) => {
        if (!req.user && !(await resolveUser(req))) return failure(res, 401, 'Please sign in to continue.', 'UNAUTHENTICATED')
        if (req.user.roles.some((role) => roles.includes(role))) return next()
        return failure(res, 403, 'Your account does not have permission for this action.', 'FORBIDDEN')
      }
    },
    requirePermission(permission) {
      return async (req, res, next) => {
        if (!req.user && !(await resolveUser(req))) return failure(res, 401, 'Please sign in to continue.', 'UNAUTHENTICATED')
        if (req.user.roles.includes('SUPER_ADMIN') || req.user.permissions.includes(permission)) return next()
        return failure(res, 403, 'Your account does not have permission for this action.', 'FORBIDDEN')
      }
    },
  }
}

