import { performance, monitorEventLoopDelay } from 'node:perf_hooks'
import { createDatabase, express, Redis, Queue, Worker } from './runtime.mjs'
import { CatalogService } from '/app/src/services/catalog.service.js'
import { publicResponseCache } from '/app/src/middleware/cache.js'
import { catalogQuerySchema } from '/app/src/validation/catalog.js'

const { prisma, pool } = createDatabase()
const redis = new Redis(process.env.REDIS_URL)
const queueConnection = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null })
const queue = new Queue('cineverse-local-benchmark', { connection: queueConnection })
const worker = new Worker('cineverse-local-benchmark', async (job) => {
  metrics.queueMaxMs = Math.max(metrics.queueMaxMs, Date.now() - job.timestamp)
  metrics.queueCount++
}, { connection: queueConnection, concurrency: 1 })
const loop = monitorEventLoopDelay({ resolution: 20 })
loop.enable()
let metrics
let durations = []
let activeRequests = 0
function reset() {
  metrics = { started: performance.now(), cpu: process.cpuUsage(), rssMax: 0, poolMax: 0, waitingMax: 0,
    databaseConnectionsMax: 0, redisPingMaxMs: 0, queueMaxMs: 0, queueCount: 0, queries: 0, slowQueries: {}, queryMaxMs: 0,
    activeMax: 0, received: 0, finished: 0, aborted: 0 }
  durations = []
  loop.reset()
}
reset()
prisma.$on('query', ({ query, duration }) => {
  metrics.queries++
  metrics.queryMaxMs = Math.max(metrics.queryMaxMs, duration)
  if (duration >= 100) {
    const table = query.match(/"(MovieCategory|MovieGenre|Movie|Genre|TVShow|Season|Episode)"/)?.[1] || 'other'
    metrics.slowQueries[table] = (metrics.slowQueries[table] || 0) + 1
  }
})
let sampling = false
async function sample() {
  metrics.rssMax = Math.max(metrics.rssMax, process.memoryUsage().rss)
  metrics.poolMax = Math.max(metrics.poolMax, pool.totalCount)
  metrics.waitingMax = Math.max(metrics.waitingMax, pool.waitingCount)
  if (sampling) return
  sampling = true
  try {
    const start = performance.now()
    await redis.ping()
    metrics.redisPingMaxMs = Math.max(metrics.redisPingMaxMs, performance.now() - start)
    const result = await pool.query('SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database()')
    metrics.databaseConnectionsMax = Math.max(metrics.databaseConnectionsMax, result.rows[0].count)
    await queue.add('probe', {})
  } catch { /* a failed sample is reflected in the next request measurements */ }
  finally { sampling = false }
}
const timer = setInterval(sample, 2000)
const app = express()
const catalog = new CatalogService({ prisma, redis, config: {} })
const cache = publicResponseCache({ redis, ttlSeconds: 30 })
app.use('/api', (_req, res, next) => {
  const started = performance.now()
  metrics.received++
  activeRequests++
  metrics.activeMax = Math.max(metrics.activeMax, activeRequests)
  res.once('finish', () => {
    metrics.finished++
    durations.push(performance.now() - started)
  })
  res.once('close', () => {
    activeRequests--
    if (!res.writableFinished) metrics.aborted++
  })
  next()
})
app.post('/bench/reset', (_req, res) => { reset(); res.json({ ok: true }) })
app.get('/bench/metrics', (_req, res) => {
  const elapsedMs = performance.now() - metrics.started
  const cpu = process.cpuUsage(metrics.cpu)
  const { started, cpu: _cpu, ...values } = metrics
  const sorted = [...durations].sort((a, b) => a - b)
  const percentile = (p) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] || 0
  res.json({ ...values, elapsedMs, cpuPercent: (cpu.user + cpu.system) / (elapsedMs * 10),
    serverP95Ms: percentile(0.95), serverP99Ms: percentile(0.99),
    serverAverageMs: sorted.reduce((sum, value) => sum + value, 0) / (sorted.length || 1),
    eventLoopP99Ms: loop.percentile(99) / 1e6, poolTotal: pool.totalCount, poolIdle: pool.idleCount, poolWaiting: pool.waitingCount })
})
for (const [route, type] of [['/api/v1/movies', 'MOVIE'], ['/api/v1/titles', undefined]]) {
  app.get(route, cache, async (req, res) => {
    const query = catalogQuerySchema.parse(req.query)
    const result = await catalog.list(query, type)
    res.json({ success: true, data: result.items, meta: { pagination: result.pagination }, message: 'Catalog loaded.' })
  })
}
app.get('/api/v1/genres', cache, async (_req, res) => res.json({ success: true, data: await catalog.genres() }))
app.get('/api/v1/catalog/filters', cache, async (req, res) => res.json({ success: true, data: { filters: await catalog.filters(req.query.type) } }))
app.get('/api/v1/titles/:id', cache, async (req, res) => {
  const title = await catalog.findById(req.params.id)
  return title ? res.json({ success: true, data: title }) : res.status(404).json({ success: false })
})
app.use((_error, _req, res, _next) => res.status(500).json({ success: false }))
const server = app.listen(3000, '0.0.0.0', () => console.log('Local catalog benchmark ready.'))
async function close() {
  clearInterval(timer)
  server.close()
  await worker.close()
  await queue.close()
  await queueConnection.quit()
  await redis.quit()
  await prisma.$disconnect()
  await pool.end()
}
process.once('SIGTERM', close)
process.once('SIGINT', close)
