import { Router } from 'express'
import { z } from 'zod'
import { failure, success } from '../http/response.js'
import { validate } from '../http/validate.js'
import { randomToken } from '../security/crypto.js'
import { clearAuthCookies, cookieNames, setAuthCookies } from '../security/cookies.js'
import { emailSchema, loginSchema, registerSchema, resetPasswordSchema, tokenSchema } from '../validation/auth.js'

const sessionIdSchema = z.object({ id: z.string().uuid() })

export function createAuthRouter({ auth, csrf, rate, authMiddleware, config, enqueueWelcome }) {
  const router = Router()
  const names = cookieNames(config)
  const passwordResetLimit = rate.passwordReset || rate.recovery
  const passwordResetConfirmLimit = rate.passwordResetConfirm || rate.recovery
  const verificationLimit = rate.verification || rate.recovery
  const refreshLimit = rate.refresh || rate.recovery

  router.get('/csrf', csrf.issue)
  router.post(['/register', '/signup'], rate.signup, validate(registerSchema), async (req, res) => {
    const result = await auth.register(req.body, req)
    await enqueueWelcome?.(result.user)
    setAuthCookies(res, config, { ...result, csrfToken: randomToken(24) })
    return success(res, { user: result.user }, 'Your account is ready.', 201)
  })
  router.post('/login', rate.login, validate(loginSchema), async (req, res) => {
    const result = await auth.login(req.body, req)
    if (!result) return failure(res, 401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS')
    await enqueueWelcome?.(result.user, true)
    setAuthCookies(res, config, { ...result, csrfToken: randomToken(24) })
    return success(res, { user: result.user }, 'Signed in successfully.')
  })
  router.post('/admin/login', rate.login, validate(loginSchema), async (req, res) => {
    const result = await auth.login(req.body, req)
    if (!result) return failure(res, 401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS')
    if (!result.user.roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role))) {
      await auth.logout(undefined, result.refreshToken)
      return failure(res, 403, 'An administrator account is required.', 'ADMIN_REQUIRED')
    }
    await enqueueWelcome?.(result.user, true)
    setAuthCookies(res, config, { ...result, csrfToken: randomToken(24) })
    return success(res, { user: result.user }, 'Administrator signed in successfully.')
  })
  router.post('/refresh', refreshLimit, async (req, res) => {
    const result = await auth.refresh(req.cookies?.[names.refresh])
    if (!result) {
      clearAuthCookies(res, config)
      return failure(res, 401, 'Your session has expired. Please sign in again.', 'SESSION_EXPIRED')
    }
    setAuthCookies(res, config, { ...result, csrfToken: randomToken(24) })
    return success(res, { user: result.user }, 'Session refreshed.')
  })
  router.post('/logout', authMiddleware.optional, async (req, res) => {
    await auth.logout(req.authSession?.id, req.cookies?.[names.refresh])
    clearAuthCookies(res, config)
    return success(res, null, 'Signed out successfully.')
  })
  router.post('/logout-all', authMiddleware.required, async (req, res) => {
    await auth.logoutEverywhere(req.user.id)
    clearAuthCookies(res, config)
    return success(res, null, 'All sessions have been signed out.')
  })
  router.post('/forgot-password', passwordResetLimit, validate(emailSchema), async (req, res) => {
    await auth.forgotPassword(req.body.email)
    return success(res, null, 'If an account matches that email, a reset link will be sent.')
  })
  router.post('/reset-password', passwordResetConfirmLimit, validate(resetPasswordSchema), async (req, res) => {
    const changed = await auth.resetPassword(req.body.token, req.body.password)
    if (!changed) return failure(res, 400, 'This reset link is invalid or expired.', 'INVALID_RESET_TOKEN')
    clearAuthCookies(res, config)
    return success(res, null, 'Password updated. Sign in with your new password.')
  })
  router.post('/verify-email', verificationLimit, validate(tokenSchema), async (req, res) => {
    const verified = await auth.verifyEmail(req.body.token)
    if (!verified) return failure(res, 400, 'This verification link is invalid or expired.', 'INVALID_VERIFICATION_TOKEN')
    return success(res, null, 'Email address verified.')
  })
  router.post(['/verify-email/send', '/verify-email/request'], verificationLimit, validate(emailSchema), async (req, res) => {
    await auth.requestVerification(req.body.email)
    return success(res, null, 'If verification is needed for that account, a link will be sent.')
  })
  router.get('/me', (req, res, next) => {
    const hasSessionCredential = Boolean(
      req.cookies?.[names.access]
      || req.cookies?.[names.refresh]
      || req.get('authorization')
    )
    if (!hasSessionCredential) return success(res, { user: null }, 'No active session.')
    return authMiddleware.required(req, res, next)
  }, (req, res) => success(res, { user: req.user }))
  router.get('/sessions', authMiddleware.required, async (req, res) => success(res, await auth.getSessions(req.user.id, req.authSession.id)))
  router.delete('/sessions/:id', authMiddleware.required, validate(sessionIdSchema, 'params'), async (req, res) => {
    const removed = await auth.revokeSession(req.user.id, req.params.id)
    if (!removed) return failure(res, 404, 'Session could not be found.', 'SESSION_NOT_FOUND')
    if (req.params.id === req.authSession.id) clearAuthCookies(res, config)
    return success(res, null, 'Session revoked.')
  })
  return router
}
