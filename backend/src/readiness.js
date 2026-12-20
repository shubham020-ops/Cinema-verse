function withDeadline(operation, milliseconds) {
  let timer
  return Promise.race([
    Promise.resolve().then(operation),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Readiness check timed out')), milliseconds)
      timer.unref()
    }),
  ]).finally(() => clearTimeout(timer))
}

export async function checkDependencies(prisma, redis) {
  const [database, cache] = await Promise.allSettled([
    withDeadline(() => prisma.$queryRaw`SELECT 1`, 4000),
    withDeadline(() => redis.ping(), 4000),
  ])
  return { database: database.status === 'fulfilled', redis: cache.status === 'fulfilled' }
}
