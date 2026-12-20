import { readFile } from 'node:fs/promises'

const [reportPath, resourcesPath] = process.argv.slice(2)
const report = JSON.parse((await readFile(reportPath, 'utf8')).replace(/^\uFEFF/, ''))
const lines = (await readFile(resourcesPath, 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean)
const samples = lines.map((line) => JSON.parse(line))
function memoryMiB(value) {
  const match = value?.match(/^([\d.]+)\s*(B|KiB|MiB|GiB|kB|MB|GB)/)
  if (!match) return 0
  return Number(match[1]) * ({ B: 1 / 1048576, KiB: 1 / 1024, MiB: 1, GiB: 1024, kB: 1000 / 1048576, MB: 1e6 / 1048576, GB: 1e9 / 1048576 }[match[2]])
}
for (const stage of report.stages) {
  const services = {}
  for (const sample of samples) {
    if (!stage.startedAt || sample.time < stage.startedAt || sample.time > stage.endedAt) continue
    const name = sample.stats.Name
    const service = name.endsWith('-api') ? 'api' : name.endsWith('-generator') ? 'generator' : name.includes('-postgres-') ? 'postgres' : name.includes('-redis-') ? 'redis' : 'other'
    const value = services[service] ||= { samples: 0, peakCpuPercent: 0, peakMemoryMiB: 0 }
    value.samples++
    value.peakCpuPercent = Math.max(value.peakCpuPercent, Number.parseFloat(sample.stats.CPUPerc) || 0)
    value.peakMemoryMiB = Math.max(value.peakMemoryMiB, memoryMiB(sample.stats.MemUsage))
  }
  console.log(JSON.stringify({ users: stage.users, rps: stage.rps, averageMs: stage.averageMs, p50Ms: stage.p50Ms,
    p95Ms: stage.p95Ms, p99Ms: stage.p99Ms, errorRate: stage.errorRate, services }))
}
