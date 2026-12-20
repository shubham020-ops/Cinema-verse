import { randomUUID } from 'node:crypto'

export function createWelcomeEmailQueue({ queue, logger }) {
  return async (user, returning = false) => {
    if (!queue || !user?.id || !user.email) return
    let timer
    try {
      await Promise.race([
        queue.add('send-email', {
          type: 'welcome', to: user.email, name: user.name, returning,
        }, { jobId: returning ? `welcome-login-${randomUUID()}` : `welcome-signup-${user.id}` }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Email queue timed out')), 1500)
          timer.unref?.()
        }),
      ])
    } catch {
      logger?.warn('Could not queue Cineverse welcome email')
    } finally {
      clearTimeout(timer)
    }
  }
}
