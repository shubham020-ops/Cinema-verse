import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { performance } from 'node:perf_hooks'
import { writeFile } from 'node:fs/promises'

const run = promisify(execFile)
const [base, api, postgres, redis, output] = process.argv.slice(2)
const internal = process.env.BENCH_INTERNAL === '1'
if (!(internal ? /^http:\/\/cineverse-load-[a-f0-9]{12}-api:3000$/ : /^http:\/\/127\.0\.0\.1:\d+$/).test(base || '')) {
  throw new Error('Only the disposable benchmark target is supported')
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const percentile = (values, p) => values.length ? values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)] : 0
const round = (n) => Math.round(n * 100) / 100
const stages = [10, 25, 50, 100, 250, 500]
const results = []

function endpoint(user, iteration) {
  const value = (user * 37 + iteration * 17) % 100
  const page = 1 + (user + iteration * 7) % 12
  if (value < 45) return ['/api/v1/movies?page=' + page + '&limit=24', 'movies']
  if (value < 65) return ['/api/v1/titles?page=' + page + '&limit=24', 'titles']
  if (value < 78) return ['/api/v1/titles?page=' + page + '&limit=24&genre=' + ['action', 'drama', 'comedy'][page % 3], 'genre']
  if (value < 88) return ['/api/v1/titles/synthetic-title-' + (1 + (user * 31 + iteration * 19) % 5000), 'detail']
  if (value < 96) return ['/api/v1/genres', 'genres']
  return ['/api/v1/catalog/filters', 'filters']
}

async function dockerStats() {
  if (internal) return []
  try {
    const { stdout } = await run('docker', ['stats', '--no-stream', '--format', '{{json .}}', api, postgres, redis], { timeout: 15000 })
    return stdout.trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)).map((row) => ({
      name: row.Name, cpuPercent: Number.parseFloat(row.CPUPerc), memory: row.MemUsage,
    }))
  } catch { return [] }
}

for (const users of stages) {
  const durationMs = users === 500 ? 60000 : 12000
  let collecting = false, stop = false, inFlight = 0, peakInFlight = 0, active = 0, peakUsers = 0
  let requests = 0, errors = 0, hits = 0, coalesced = 0
  const latencies = [], endpoints = {}, samples = [], containerSamples = []
  const start = performance.now()
  const tasks = Array.from({ length: users }, (_, user) => (async () => {
    await sleep(2000 * user / users)
    if (stop) return
    active++; peakUsers = Math.max(peakUsers, active)
    for (let iteration = 0; !stop; iteration++) {
      const [path, name] = endpoint(user, iteration)
      const time = performance.now()
      inFlight++; if (collecting) peakInFlight = Math.max(peakInFlight, inFlight)
      let ok = false, hit = false, shared = false
      try {
        const response = await fetch(base + path, { signal: AbortSignal.timeout(3000) })
        await response.arrayBuffer()
        ok = response.ok; hit = response.headers.get('x-cache') === 'HIT'; shared = response.headers.get('x-cache') === 'COALESCED'
      } catch { /* counted as an HTTP failure */ }
      inFlight--
      if (collecting) {
        const ms = performance.now() - time
        requests++; if (!ok) errors++; if (hit) hits++; if (shared) coalesced++
        latencies.push(ms)
        const row = endpoints[name] ||= { requests: 0, errors: 0 }
        row.requests++; if (!ok) row.errors++
      }
      await sleep(250 + ((user * 13 + iteration * 29) % 250))
    }
    active--
  })())
  await sleep(4000)
  await fetch(base + '/bench/reset', { method: 'POST' })
  collecting = true
  const measured = performance.now()
  const startedAt = new Date().toISOString()
  let earlyStop = false
  let nextContainerSample = 0
  const monitor = (async () => {
    while (collecting) {
      try {
        const snapshot = await (await fetch(base + '/bench/metrics', { signal: AbortSignal.timeout(5000) })).json()
        samples.push(snapshot)
      } catch { /* reported by missing samples */ }
      if (performance.now() >= nextContainerSample) {
        containerSamples.push(...await dockerStats())
        nextContainerSample = performance.now() + 4000
      }
      const elapsed = performance.now() - measured
      if (elapsed > 4000 && requests && errors / requests > 0.05) { earlyStop = true; stop = true; break }
      await sleep(1000)
    }
  })()
  while (!stop && performance.now() - measured < durationMs) await sleep(100)
  stop = true; collecting = false
  const elapsed = (performance.now() - measured) / 1000
  const endedAt = new Date().toISOString()
  await Promise.all(tasks); await monitor
  latencies.sort((a, b) => a - b)
  const final = await (await fetch(base + '/bench/metrics')).json()
  const resource = {}
  for (const row of containerSamples) {
    const entry = resource[row.name] ||= { peakCpuPercent: 0, peakMemory: '' }
    if (row.cpuPercent >= entry.peakCpuPercent) { entry.peakCpuPercent = row.cpuPercent; entry.peakMemory = row.memory }
  }
  const result = { users, peakUsers, peakInFlight, startedAt, endedAt, durationSeconds: round(elapsed), requests,
    rps: round(requests / elapsed), averageMs: round(latencies.reduce((a, b) => a + b, 0) / (latencies.length || 1)),
    p50Ms: round(percentile(latencies, 0.5)), p95Ms: round(percentile(latencies, 0.95)), p99Ms: round(percentile(latencies, 0.99)),
    errorRate: round(errors / (requests || 1) * 100), cacheHitRate: round(hits / (requests || 1) * 100), coalesced,
    endpoints, server: final, containers: resource, earlyStop }
  results.push(result)
  console.log(JSON.stringify(result))
  if (earlyStop || !requests || result.p95Ms > 2000) break
  if (performance.now() - start < 16000) await sleep(1000)
}
const report = JSON.stringify({ generatedAt: new Date().toISOString(), stages: results }, null, 2)
if (output === '-') console.log('RESULT_JSON:' + JSON.stringify({ generatedAt: new Date().toISOString(), stages: results }))
else await writeFile(output, report)
