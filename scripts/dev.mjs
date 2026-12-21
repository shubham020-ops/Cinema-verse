import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
function viteCommand(app, port) {
  const require = createRequire(path.join(root, app, 'package.json'))
  const vite = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js')
  return { cwd: path.join(root, app), args: [vite, '--port', String(port), '--strictPort'] }
}

const commands = [
  viteCommand('frontend', 5173),
  viteCommand('admin', 5174),
  { cwd: path.join(root, 'backend'), args: ['--watch', 'src/server.js'] },
]
const children = commands.map(({ cwd, args }) => spawn(process.execPath, args, { cwd, stdio: 'inherit' }))
let stopping = false
function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill()
  process.exitCode = code
}
for (const child of children) {
  child.on('error', () => stop(1))
  child.on('exit', code => { if (!stopping) stop(code || 1) })
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
