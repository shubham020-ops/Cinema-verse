import { createServer } from 'node:http'
import { checkDependencies } from './readiness.js'

export function startWorkerHealth({ port, prisma, redis, isRunning }) {
  const server = createServer(async (request, response) => {
    if (request.url !== '/ready') {
      response.writeHead(404).end()
      return
    }
    const checks = await checkDependencies(prisma, redis)
    const ready = isRunning() && Object.values(checks).every(Boolean)
    response.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ status: ready ? 'ready' : 'not_ready' }))
  })
  server.listen(port, '127.0.0.1')
  return server
}
