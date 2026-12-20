import { describe, expect, it, vi } from 'vitest'
import { AuthService } from '../services/auth.service.js'
import { sha256 } from '../security/crypto.js'

const sessionId = 'fdff8992-0800-4e95-a50f-302859266ac2'
const userId = 'a1251ed5-e54b-4a33-bab2-1c66f7a6e219'
const config = { JWT_ACCESS_SECRET: 'test-access-secret-long-enough-for-local-unit-tests', JWT_REFRESH_SECRET: 'test-refresh-secret-long-enough-for-local-unit-tests' }

function validSession(token) {
  return {
    id: sessionId, userId, refreshTokenHash: sha256(token), expiresAt: new Date(Date.now() + 60_000), revokedAt: null,
    user: {
      id: userId, email: 'viewer@example.com', name: 'Viewer', avatarKey: null, profile: {}, emailVerifiedAt: new Date(),
      status: 'ACTIVE', deletedAt: null, userRoles: [{ role: { name: 'USER' } }],
    },
  }
}

describe('refresh-session rotation', () => {
  it('rotates the refresh hash and returns a new signed access token', async () => {
    const current = `${sessionId}.${'a'.repeat(43)}`
    const session = validSession(current)
    const updateMany = vi.fn(async () => ({ count: 1 }))
    const auth = new AuthService({
      prisma: { userSession: { findUnique: vi.fn(async () => session), updateMany } },
      config,
      logger: { warn: vi.fn() },
    })

    const result = await auth.refresh(current)
    expect(result.user.id).toBe(userId)
    expect(result.refreshToken).not.toBe(current)
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: sessionId, refreshTokenHash: sha256(current) }),
      data: expect.objectContaining({ refreshTokenHash: sha256(result.refreshToken) }),
    }))
    expect(result.accessToken.split('.')).toHaveLength(3)
  })

  it('revokes a session when a previously rotated refresh token is reused', async () => {
    const reused = `${sessionId}.${'a'.repeat(43)}`
    const updateMany = vi.fn(async () => ({ count: 1 }))
    const logger = { warn: vi.fn() }
    const auth = new AuthService({
      prisma: { userSession: { findUnique: vi.fn(async () => validSession(`${sessionId}.${'b'.repeat(43)}`)), updateMany } },
      config,
      logger,
    })

    await expect(auth.refresh(reused)).resolves.toBeNull()
    expect(updateMany).toHaveBeenCalledWith({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: expect.any(Date) } })
    expect(logger.warn).toHaveBeenCalledOnce()
  })

  it('rejects expired or revoked sessions without rotation', async () => {
    const current = `${sessionId}.${'a'.repeat(43)}`
    const session = { ...validSession(current), expiresAt: new Date(Date.now() - 1) }
    const updateMany = vi.fn()
    const auth = new AuthService({ prisma: { userSession: { findUnique: vi.fn(async () => session), updateMany } }, config, logger: { warn: vi.fn() } })

    await expect(auth.refresh(current)).resolves.toBeNull()
    expect(updateMany).not.toHaveBeenCalled()
  })
})
