import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { once } from 'node:events'

const run = promisify(execFile)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const options = { cwd: '/app', maxBuffer: 2 * 1024 * 1024 }
const worker = spawn('node', ['src/media-worker.js'], { cwd: '/app', stdio: 'ignore' })
let prisma
let redis
let server
let stage = 'dependency initialization'
try {
  const { createPrismaClient } = await import('/app/src/db/prismaClient.js')
  prisma = createPrismaClient()
  const { default: express } = await import('express')
  const { default: Redis } = await import('ioredis')
  const { createHealthRouter } = await import('/app/src/routes/health.routes.js')
  redis = new Redis(process.env.REDIS_URL)
  const app = express()
  app.use(createHealthRouter({ prisma, redis, logger: { warn() {} } }))
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const health = await fetch('http://127.0.0.1:' + server.address().port + '/health/ready')
  if (!health.ok) throw new Error('API readiness failed')
  stage = 'sample generation'
  await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '2', '-c:v', 'libx264',
    '-threads', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '/tmp/cineverse-synthetic.mp4'], options)
  await writeFile('/tmp/cineverse-source.json', JSON.stringify({
    provider: 'synthetic-test', externalId: 'generated-pattern', sourceReference: '/tmp/cineverse-synthetic.mp4',
    mediaType: 'short', licenseName: 'Generated test pattern', rightsStatus: 'approved',
    processingAllowed: true, redistributionAllowed: false, verifiedAt: new Date().toISOString(),
  }))
  stage = 'source registration and queueing'
  const registered = await run('node', ['src/media-cli.js', 'register', '/tmp/cineverse-source.json'], options)
  const sourceId = registered.stdout.match(/Registered source ([\da-f-]+)/)?.[1]
  if (!sourceId) throw new Error('Source registration failed')
  const queued = await run('node', ['src/media-cli.js', 'queue', sourceId], options)
  const jobId = queued.stdout.match(/Queued media job ([\da-f-]+)/)?.[1]
  if (!jobId) throw new Error('Job queueing failed')
  let record
  stage = 'worker processing'
  for (let attempt = 0; attempt < 180; attempt += 1) {
    if (worker.exitCode !== null) throw new Error('Worker exited early')
    record = await prisma.mediaProcessingJob.findUnique({ where: { id: jobId } })
    if (record?.status === 'completed') break
    if (record?.status === 'failed') throw new Error('Worker reported failure')
    await sleep(1000)
  }
  if (record?.status !== 'completed' || !record.outputReference) throw new Error('Worker did not complete')
  stage = 'HLS decoding and rendition validation'
  await run('ffmpeg', ['-v', 'error', '-i', record.outputReference, '-t', '1', '-f', 'null', '-'], options)
  const probe = await run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', record.outputReference], options)
  const heights = [...new Set(JSON.parse(probe.stdout).streams.filter((stream) => stream.codec_type === 'video').map((stream) => stream.height))]
  if (![360, 480, 720].every((height) => heights.includes(height))) throw new Error('Expected renditions missing')
  const workerHealth = await fetch('http://127.0.0.1:3002/ready')
  if (!workerHealth.ok) throw new Error('Worker readiness failed')
  console.log('PASS: API health router, PostgreSQL, Redis queue, worker readiness, three HLS renditions and FFmpeg decoding')
} catch {
  console.error('FAIL: isolated verification stopped during ' + stage)
  process.exitCode = 1
} finally {
  worker.kill('SIGTERM')
  server?.closeAllConnections()
  server?.close()
  await redis?.quit().catch(() => redis.disconnect())
  await prisma?.$disconnect()
}
