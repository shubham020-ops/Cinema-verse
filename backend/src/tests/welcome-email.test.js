import { describe, expect, it, vi } from 'vitest'

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn(async () => {}) }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }))
import { createEmailSender } from '../services/email.service.js'
import { createWelcomeEmailQueue } from '../services/welcomeEmail.service.js'

describe('Cineverse welcome email', () => {
  it('queues signup and returning-user messages with separate job IDs', async () => {
    const queue = { add: vi.fn(async () => {}) }
    const enqueue = createWelcomeEmailQueue({ queue })
    const user = { id: 'user-1', name: 'Viewer', email: 'viewer@example.com' }
    await enqueue(user)
    await enqueue(user, true)
    expect(queue.add).toHaveBeenNthCalledWith(1, 'send-email', {
      type: 'welcome', to: user.email, name: user.name, returning: false,
    }, { jobId: 'welcome-signup-user-1' })
    expect(queue.add.mock.calls[1][2].jobId).toMatch(/^welcome-login-/)
    expect(queue.add.mock.calls[1][1].returning).toBe(true)
  })

  it('does not fail the caller when the queue is unavailable', async () => {
    const logger = { warn: vi.fn() }
    const enqueue = createWelcomeEmailQueue({ queue: { add: vi.fn(async () => { throw new Error('offline') }) }, logger })
    await expect(enqueue({ id: 'user-1', email: 'viewer@example.com' })).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalledOnce()
  })

  it('renders branded HTML and plain text without sending real mail', async () => {
    const send = createEmailSender({
      EMAIL_HOST: 'smtp.example.com', EMAIL_PORT: 587, EMAIL_USER: 'test', EMAIL_PASSWORD: 'test',
      EMAIL_FROM: 'Cineverse <test@example.com>', FRONTEND_URL: 'https://cineverse.example',
    })
    await send({ type: 'welcome', to: 'viewer@example.com', name: '<Viewer>', returning: true })
    const message = sendMail.mock.calls.at(-1)[0]
    expect(message.subject).toBe('Welcome back to Cineverse')
    expect(message.text).toContain('https://cineverse.example/')
    expect(message.html).toContain('&lt;Viewer&gt;')
    expect(message.html).toContain('cineverse-email-mark.png')
  })
})
