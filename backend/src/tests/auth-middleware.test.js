import { describe, expect, it, vi } from 'vitest'
import { SignJWT } from 'jose'
import { createAuthMiddleware } from '../middleware/authenticate.js'

const userId = 'a1251ed5-e54b-4a33-bab2-1c66f7a6e219'
const sessionId = 'fdff8992-0800-4e95-a50f-302859266ac2'
const config = { JWT_ACCESS_SECRET: 'test-access-secret-long-enough-for-local-unit-tests', COOKIE_SECURE: false, COOKIE_DOMAIN: '' }

async function accessToken() {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuer('cineverse-api')
    .setAudience('cineverse-web')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(config.JWT_ACCESS_SECRET))
}

function makeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}

function createMiddlewareFor(roleName) {
  const token = accessToken()
  const prisma = {
    userSession: {
      findUnique: vi.fn(async () => ({
        id: sessionId,
        userId,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: {
          id: userId, email: 'admin@example.com', name: 'Admin', status: 'ACTIVE', deletedAt: null, emailVerifiedAt: new Date(),
          userRoles: [{ role: { name: roleName, permissions: [{ permission: { key: 'catalog:write' } }] } }],
        },
      })),
    },
  }
  return token.then((value) => ({ middleware: createAuthMiddleware({ prisma, config }), req: { cookies: { cv_access: value }, get: () => undefined } }))
}

describe('admin role authentication', () => {
  it('allows a valid SUPER_ADMIN session through admin role and catalog permission checks', async () => {
    const { middleware, req } = await createMiddlewareFor('SUPER_ADMIN')
    const res = makeResponse()
    const next = vi.fn()
    await middleware.requireRole('ADMIN', 'SUPER_ADMIN')(req, res, next)
    expect(next).toHaveBeenCalledOnce()
    expect(req.user.roles).toEqual(['SUPER_ADMIN'])
    expect(req.user.permissions).toContain('catalog:write')
    await middleware.requirePermission('catalog:write')(req, res, next)
    expect(next).toHaveBeenCalledTimes(2)
  })

  it('returns 403 for a valid non-admin session and 401 when the access cookie is absent', async () => {
    const { middleware, req } = await createMiddlewareFor('USER')
    const forbidden = makeResponse()
    await middleware.requireRole('ADMIN', 'SUPER_ADMIN')(req, forbidden, vi.fn())
    expect(forbidden.statusCode).toBe(403)

    const unauthenticated = makeResponse()
    await middleware.requireRole('ADMIN', 'SUPER_ADMIN')({ cookies: {}, get: () => undefined }, unauthenticated, vi.fn())
    expect(unauthenticated.statusCode).toBe(401)
  })
})
