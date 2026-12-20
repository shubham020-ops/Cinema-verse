import argon2 from 'argon2'
import { SignJWT } from 'jose'
import { randomUUID } from 'node:crypto'
import { randomToken, sha256, keyedHash, safeEqual } from '../security/crypto.js'
import { REFRESH_TTL_MS } from '../security/cookies.js'

const accessKey = (secret) => new TextEncoder().encode(secret)
const sessionInclude = { userRoles: { include: { role: true } } }

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarKey: user.avatarKey,
    profile: user.profile,
    isEmailVerified: Boolean(user.emailVerifiedAt),
    roles: (user.userRoles || []).map(({ role }) => role.name),
  }
}

export class AuthService {
  constructor({ prisma, config, enqueueEmail = async () => {}, logger }) {
    this.prisma = prisma
    this.config = config
    this.enqueueEmail = enqueueEmail
    this.logger = logger
  }

  async createTokens(user, session) {
    const accessToken = await new SignJWT({ sid: session.id })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuer('cineverse-api')
      .setAudience('cineverse-web')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(accessKey(this.config.JWT_ACCESS_SECRET))
    return { accessToken, refreshToken: session.refreshToken }
  }

  makeRefreshToken() {
    return `${randomUUID()}.${randomToken(32)}`
  }

  async issueFor(user, req) {
    const refreshToken = this.makeRefreshToken()
    const session = await this.prisma.userSession.create({ data: this.sessionData(user, req, refreshToken) })
    session.refreshToken = refreshToken
    return this.createTokens(user, session)
  }

  sessionData(user, req, refreshToken) {
    return {
      id: refreshToken.split('.', 1)[0],
      userId: user.id,
      refreshTokenHash: sha256(refreshToken),
      userAgent: String(req.get('user-agent') || '').slice(0, 512) || null,
      ipHash: req.ip ? keyedHash(req.ip, this.config.JWT_REFRESH_SECRET) : null,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    }
  }

  async register(input, req) {
    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 64 * 1024,
      timeCost: 3,
      parallelism: 1,
    })
    const refreshToken = this.makeRefreshToken()
    const { user, session } = await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.upsert({
        where: { name: 'USER' },
        update: {},
        create: { name: 'USER' },
      })
      const createdUser = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          userRoles: { create: { roleId: role.id } },
        },
        include: sessionInclude,
      })
      const createdSession = await tx.userSession.create({ data: this.sessionData(createdUser, req, refreshToken) })
      return { user: createdUser, session: createdSession }
    })
    session.refreshToken = refreshToken
    const tokens = await this.createTokens(user, session)
    if (this.emailEnabled()) {
      const token = await this.createSecurityToken(user, 'VERIFY_EMAIL')
      try { await this.enqueueEmail({ type: 'verify-email', to: user.email, name: user.name, token }) }
      catch (error) { this.logger.warn({ code: error.code }, 'Verification email could not be queued') }
    }
    return { user: publicUser(user), ...tokens }
  }

  async login(input, req) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email }, include: sessionInclude })
    const valid = user && user.status === 'ACTIVE' && !user.deletedAt && await argon2.verify(user.passwordHash, input.password)
    if (!valid) return null
    return { user: publicUser(user), ...(await this.issueFor(user, req)) }
  }

  async refresh(rawToken) {
    if (typeof rawToken !== 'string' || !/^[a-f\d-]{36}\.[A-Za-z0-9_-]{40,100}$/i.test(rawToken)) return null
    const [sessionId] = rawToken.split('.', 1)
    const session = await this.prisma.userSession.findUnique({ where: { id: sessionId }, include: { user: { include: sessionInclude } } })
    if (!session || session.revokedAt || session.expiresAt <= new Date()) return null
    if (!safeEqual(sha256(rawToken), session.refreshTokenHash)) {
      await this.prisma.userSession.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date() } })
      this.logger.warn({ sessionId: session.id }, 'Refresh-token reuse detected; session revoked')
      return null
    }
    if (session.user.status !== 'ACTIVE' || session.user.deletedAt) return null

    const nextRefreshToken = this.makeRefreshToken()
    const nextExpiry = new Date(Date.now() + REFRESH_TTL_MS)
    const result = await this.prisma.userSession.updateMany({
      where: { id: session.id, refreshTokenHash: sha256(rawToken), revokedAt: null, expiresAt: { gt: new Date() } },
      data: { refreshTokenHash: sha256(nextRefreshToken), expiresAt: nextExpiry, lastUsedAt: new Date() },
    })
    if (result.count !== 1) return null
    return { user: publicUser(session.user), ...(await this.createTokens(session.user, { id: session.id })), refreshToken: nextRefreshToken }
  }

  async logout(sessionId, rawRefreshToken) {
    if (!sessionId && typeof rawRefreshToken === 'string') {
      const [refreshSessionId] = rawRefreshToken.split('.', 1)
      if (/^[a-f\d-]{36}$/i.test(refreshSessionId)) {
        const session = await this.prisma.userSession.findUnique({ where: { id: refreshSessionId } })
        if (session && safeEqual(session.refreshTokenHash, sha256(rawRefreshToken))) sessionId = session.id
      }
    }
    if (sessionId) await this.prisma.userSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } })
  }

  async logoutEverywhere(userId) {
    await this.prisma.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })
  }

  async getSessions(userId, currentId) {
    const sessions = await this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
      orderBy: { lastUsedAt: 'desc' },
    })
    return sessions.map((session) => ({ ...session, current: session.id === currentId }))
  }

  async revokeSession(userId, sessionId) {
    const result = await this.prisma.userSession.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } })
    return result.count > 0
  }

  async createSecurityToken(user, purpose) {
    const token = randomToken(32)
    const ttl = purpose === 'RESET_PASSWORD' ? 60 * 60_000 : 24 * 60 * 60_000
    await this.prisma.securityToken.create({
      data: { userId: user.id, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttl) },
    })
    return token
  }

  async forgotPassword(email) {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, email: true, name: true, status: true } })
    if (user?.status === 'ACTIVE' && this.emailEnabled()) {
      const token = await this.createSecurityToken(user, 'RESET_PASSWORD')
      try { await this.enqueueEmail({ type: 'password-reset', to: user.email, name: user.name, token }) }
      catch (error) { this.logger.warn({ code: error.code }, 'Password recovery email could not be queued') }
    }
    return { success: true }
  }

  async requestVerification(email) {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, email: true, name: true, status: true, emailVerifiedAt: true } })
    if (user?.status === 'ACTIVE' && !user.emailVerifiedAt && this.emailEnabled()) {
      const token = await this.createSecurityToken(user, 'VERIFY_EMAIL')
      try { await this.enqueueEmail({ type: 'verify-email', to: user.email, name: user.name, token }) }
      catch (error) { this.logger.warn({ code: error.code }, 'Verification email could not be queued') }
    }
    return { success: true }
  }

  async verifyEmail(token) {
    const record = await this.prisma.securityToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } })
    if (!record || record.purpose !== 'VERIFY_EMAIL' || record.usedAt || record.expiresAt <= new Date()) return false
    const now = new Date()
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.securityToken.updateMany({ where: { id: record.id, purpose: 'VERIFY_EMAIL', usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })
      if (claimed.count !== 1) return false
      await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: now } })
      return true
    })
  }

  async resetPassword(token, password) {
    const record = await this.prisma.securityToken.findUnique({ where: { tokenHash: sha256(token) } })
    if (!record || record.purpose !== 'RESET_PASSWORD' || record.usedAt || record.expiresAt <= new Date()) return false
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 64 * 1024, timeCost: 3, parallelism: 1 })
    const now = new Date()
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.securityToken.updateMany({ where: { id: record.id, purpose: 'RESET_PASSWORD', usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })
      if (claimed.count !== 1) return false
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } })
      await tx.userSession.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } })
      return true
    })
  }

  async changePassword(userId, currentPassword, password) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } })
    if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) return false
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 64 * 1024, timeCost: 3, parallelism: 1 })
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ])
    return true
  }

  emailEnabled() {
    return Boolean(this.config.EMAIL_HOST && this.config.EMAIL_USER && this.config.EMAIL_PASSWORD)
  }
}

export { publicUser }
