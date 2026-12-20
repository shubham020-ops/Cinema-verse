import { deliveryStatus } from './resendEmail.service.js'

export async function refreshEmailDeliveries(prisma, resend) {
  if (!resend) return { checked: 0 }
  const pending = await prisma.emailDelivery.findMany({
    where: { providerId: { not: null }, status: { in: ['sent', 'delivery_delayed'] } },
    orderBy: [{ lastCheckedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    take: 50,
  })
  for (const entry of pending) {
    try {
      const status = deliveryStatus(await resend.status(entry.providerId))
      await prisma.emailDelivery.update({ where: { jobKey: entry.jobKey }, data: { status, lastCheckedAt: new Date() } })
    } catch {
      await prisma.emailDelivery.update({ where: { jobKey: entry.jobKey }, data: { lastCheckedAt: new Date() } })
    }
  }
  return { checked: pending.length }
}

export async function queueCollectionDigests(prisma, queue, scheduledAt) {
  const date = new Date(scheduledAt)
  const day = date.toISOString().slice(0, 10)
  const since = new Date(date.getTime() - 24 * 60 * 60 * 1000)
  let cursor
  let queued = 0
  while (true) {
    const users = await prisma.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null, watchlist: { items: { some: { movie: { status: 'PUBLISHED', deletedAt: null, updatedAt: { gte: since } } } } } },
      select: { id: true, name: true, email: true, profile: true, watchlist: { select: { items: {
        where: { movie: { status: 'PUBLISHED', deletedAt: null, updatedAt: { gte: since } } },
        select: { movie: { select: { title: true, description: true } } },
        orderBy: { movie: { updatedAt: 'desc' } }, take: 12,
      } } } },
      orderBy: { id: 'asc' }, take: 100, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })
    const jobs = users.filter((user) => user.profile?.viewingPreferences?.notifications === true && user.watchlist?.items.length)
      .map((user) => ({
        name: 'send-email',
        data: { type: 'update', userId: user.id, to: user.email, name: user.name, titles: user.watchlist.items.map(({ movie }) => movie) },
        opts: { jobId: `digest-${day}-${user.id}`, attempts: 4, backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: { count: 1000, age: 86400 }, removeOnFail: { count: 5000, age: 604800 } },
      }))
    if (jobs.length) await queue.addBulk(jobs)
    queued += jobs.length
    if (users.length < 100) break
    cursor = users.at(-1).id
  }
  return { queued }
}
