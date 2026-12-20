import express, { Router } from 'express'
import { pipeline } from 'node:stream/promises'
import { avatarMaxBytes, avatarMimeTypes, prepareAvatar } from '../services/avatarImage.js'
import { z } from 'zod'
import argon2 from 'argon2'
import { failure, success } from '../http/response.js'
import { validate } from '../http/validate.js'
import { clearAuthCookies } from '../security/cookies.js'
import { changePasswordSchema, profileSchema } from '../validation/auth.js'

const confirmSchema = z.object({ password: z.string().min(1).max(128) })

export function createUsersRouter({ prisma, auth, authMiddleware, config, storage }) {
  const router = Router()
  router.get(['/me'], authMiddleware.required, async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, email: true, name: true, avatarKey: true, profile: true, status: true, emailVerifiedAt: true, createdAt: true, userRoles: { include: { role: true } } },
    })
    return success(res, { ...user, avatarUrl: user.avatarKey ? '/api/v1/users/me/avatar/image' : null, isEmailVerified: Boolean(user.emailVerifiedAt), roles: user.userRoles.map(({ role }) => role.name), userRoles: undefined, emailVerifiedAt: undefined })
  })
  router.get('/me/avatar', authMiddleware.required, async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { avatarKey: true } })
    if (!user?.avatarKey) return failure(res, 404, 'No profile image is configured.', 'MEDIA_NOT_FOUND')
    return success(res, { url: '/api/v1/users/me/avatar/image' })
  })
  router.get('/me/avatar/image', authMiddleware.required, async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { avatarKey: true } })
    if (!user?.avatarKey) return failure(res, 404, 'No profile image is configured.', 'MEDIA_NOT_FOUND')
    const { body, contentType } = await storage.readAvatar(user.avatarKey, req.user.id)
    res.set({ 'Content-Type': contentType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
    if (Buffer.isBuffer(body)) return res.send(body)
    await pipeline(body, res)
  })
  router.post('/me/avatar', authMiddleware.required, express.raw({ type: avatarMimeTypes, limit: avatarMaxBytes }), async (req, res) => {
    const bytes = await prepareAvatar(req.body, req.get('content-type')?.split(';')[0].trim().toLowerCase())
    const key = await storage.storeAvatar(bytes, req.user.id)
    try {
      const user = await prisma.user.update({ where: { id: req.user.id }, data: { avatarKey: key }, select: { id: true, avatarKey: true } })
      return success(res, user, 'Profile picture updated.')
    } catch (error) {
      await storage.deleteObject({ category: 'avatar', key, userId: req.user.id }).catch(() => {})
      throw error
    }
  })
  router.delete('/me/avatar', authMiddleware.required, async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { avatarKey: true } })
    if (!user?.avatarKey) return success(res, null, 'No profile picture was configured.')
    await storage.deleteObject({ category: 'avatar', key: user.avatarKey, userId: req.user.id })
    await prisma.user.update({ where: { id: req.user.id }, data: { avatarKey: null } })
    return success(res, null, 'Profile picture removed.')
  })
  router.patch('/me', authMiddleware.required, validate(profileSchema), async (req, res) => {
    if (req.body.avatarKey && !req.body.avatarKey.startsWith(`private/avatar/${req.user.id}/`)) return failure(res, 422, 'Profile images must be uploaded to your private avatar folder.', 'AVATAR_KEY_INVALID')
    const user = await prisma.user.update({ where: { id: req.user.id }, data: req.body, select: { id: true, email: true, name: true, avatarKey: true, profile: true, updatedAt: true } })
    return success(res, user, 'Profile updated.')
  })
  router.patch('/me/password', authMiddleware.required, validate(changePasswordSchema), async (req, res) => {
    const changed = await auth.changePassword(req.user.id, req.body.currentPassword, req.body.password)
    if (!changed) return failure(res, 400, 'Current password is incorrect.', 'CURRENT_PASSWORD_INVALID')
    clearAuthCookies(res, config)
    return success(res, null, 'Password updated. Please sign in again.')
  })
  router.delete('/me', authMiddleware.required, validate(confirmSchema), async (req, res) => {
    const current = await prisma.user.findUnique({ where: { id: req.user.id }, select: { passwordHash: true } })
    if (!current || !(await argon2.verify(current.passwordHash, req.body.password))) return failure(res, 400, 'Password confirmation failed.', 'CURRENT_PASSWORD_INVALID')
    await prisma.$transaction([
      prisma.user.update({ where: { id: req.user.id }, data: { status: 'DELETED', deletedAt: new Date(), email: `deleted-${req.user.id}@invalid.cineverse`, name: 'Deleted user', avatarKey: null, profile: {}, emailVerifiedAt: null, passwordHash: `disabled:${req.user.id}` } }),
      prisma.userSession.updateMany({ where: { userId: req.user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      prisma.securityToken.deleteMany({ where: { userId: req.user.id } }),
      prisma.watchlist.deleteMany({ where: { userId: req.user.id } }),
      prisma.favorite.deleteMany({ where: { userId: req.user.id } }),
      prisma.watchHistory.deleteMany({ where: { userId: req.user.id } }),
      prisma.review.updateMany({ where: { userId: req.user.id, deletedAt: null }, data: { deletedAt: new Date(), title: null, body: '[removed]', rating: null } }),
      prisma.rating.deleteMany({ where: { userId: req.user.id } }),
      prisma.notification.deleteMany({ where: { userId: req.user.id } }),
    ])
    clearAuthCookies(res, config)
    return success(res, null, 'Account deletion requested.')
  })
  return router
}

