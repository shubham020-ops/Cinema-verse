import express from 'express'
import { request } from 'node:http'
import path from 'node:path'

const app = express()
const dist = path.resolve('dist')

app.use(['/api', '/health'], (req, res) => {
  const upstream = request({ hostname: 'api', port: 3001, path: req.originalUrl, method: req.method, headers: req.headers }, (reply) => {
    res.writeHead(reply.statusCode, reply.headers)
    reply.pipe(res)
  })
  upstream.on('error', () => {
    if (!res.headersSent) res.status(502).end()
    else res.end()
  })
  req.pipe(upstream)
})

app.use('/assets', express.static(path.join(dist, 'assets'), { maxAge: '1y', immutable: true }))
app.use(express.static(dist))
app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(404).end()
  return res.sendFile(path.join(dist, 'index.html'))
})
app.listen(8080, '0.0.0.0')
