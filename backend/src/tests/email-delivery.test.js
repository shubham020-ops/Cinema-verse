import { describe, expect, it, vi } from 'vitest'
import { createResendClient, deliveryStatus } from '../services/resendEmail.service.js'
import { engagementEmail } from '../services/engagementEmail.template.js'
import { queueCollectionDigests, refreshEmailDeliveries } from '../services/emailDelivery.service.js'

describe('engagement delivery', () => {
  it('renders branded updates with escaped titles and a text fallback', () => {
    const message = engagementEmail({ type: 'update', name: '<Viewer>', titles: [{ title: '<Film>', description: 'A story' }] }, 'https://cineverse.example')
    expect(message.html).toContain('cineverse-email-mark.png')
    expect(message.html).toContain('&lt;Film&gt;')
    expect(message.text).toContain('A story')
    expect(message.text).toContain('/my-list')
  })

  it('uses the same request key for a retried send and records the provider ID', async () => {
    const request = vi.fn(async () => ({ ok: true, json: async () => ({ id: 'provider-1' }) }))
    const client = createResendClient({ RESEND_API_KEY: 'test', RESEND_FROM: 'Cineverse <mail@example.com>' }, request)
    await expect(client.send({ to: 'viewer@example.com', subject: 'Hello', html: '<p>Hello</p>', text: 'Hello' }, 'job-1'))
      .resolves.toEqual({ provider: 'resend', id: 'provider-1' })
    expect(request.mock.calls[0][1].headers['Idempotency-Key']).toBe('job-1')
  })

  it('records delivery status without storing open or click activity', async () => {
    const prisma = { emailDelivery: {
      findMany: vi.fn(async () => [{ jobKey: 'job-1', providerId: 'provider-1' }]),
      update: vi.fn(async () => {}),
    } }
    await refreshEmailDeliveries(prisma, { status: async () => 'opened' })
    expect(prisma.emailDelivery.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'delivered' }),
    }))
    expect(deliveryStatus('bounced')).toBe('bounced')
  })

  it('queues digests only for users who opted in', async () => {
    const prisma = { user: { findMany: vi.fn(async () => [
      { id: 'one', email: 'one@example.com', name: 'One', profile: { viewingPreferences: { notifications: true } }, watchlist: { items: [{ movie: { title: 'Film' } }] } },
      { id: 'two', email: 'two@example.com', profile: {}, watchlist: { items: [{ movie: { title: 'Other' } }] } },
    ]) } }
    const queue = { addBulk: vi.fn(async () => {}) }
    await expect(queueCollectionDigests(prisma, queue, '2026-12-20T09:00:00Z')).resolves.toEqual({ queued: 1 })
    expect(queue.addBulk.mock.calls[0][0][0].opts.jobId).toBe('digest-2026-12-20-one')
  })
})
