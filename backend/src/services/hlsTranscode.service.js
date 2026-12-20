import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const runFile = promisify(execFile)
const profiles = [
  { height: 360, bitrate: 800 }, { height: 480, bitrate: 1400 },
  { height: 720, bitrate: 2800 }, { height: 1080, bitrate: 5000 },
]

export function selectProfiles(height) {
  if (!Number.isFinite(height) || height < 2) throw new Error('Video height is unavailable')
  const selected = profiles.filter((profile) => profile.height <= height)
  return selected.length ? selected : [{ height: Math.floor(height / 2) * 2, bitrate: 500 }]
}

export function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    child.stderr.resume()
    child.once('error', () => reject(new Error('FFmpeg could not be started')))
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error('FFmpeg exited with code ' + code)))
  })
}

export async function validatePlaylist(file) {
  const content = await readFile(file, 'utf8')
  const lines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const segments = lines.filter((line) => !line.startsWith('#'))
  if (lines[0] !== '#EXTM3U' || !lines.includes('#EXT-X-ENDLIST') ||
      !lines.some((line) => line.startsWith('#EXTINF:')) || !segments.length) {
    throw new Error('HLS playlist is incomplete')
  }
  for (const segment of segments) {
    const info = await stat(path.join(path.dirname(file), segment))
    if (!info.isFile() || !info.size) throw new Error('HLS segment is empty')
  }
  return segments.length
}

export async function transcodeHls(source, outputRoot) {
  const input = path.resolve(source)
  const info = await stat(input)
  if (!info.isFile()) throw new Error('Media source is not a file')
  const { stdout } = await runFile('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', input], { timeout: 30000, maxBuffer: 4 * 1024 * 1024 })
  const video = JSON.parse(stdout).streams?.find((stream) => stream.codec_type === 'video')
  const selected = selectProfiles(Number(video?.height))
  await mkdir(outputRoot, { recursive: true })
  const directory = await mkdtemp(path.join(path.resolve(outputRoot), 'hls-'))
  for (const profile of selected) {
    const variant = path.join(directory, String(profile.height))
    await mkdir(variant)
    await runFfmpeg(['-nostdin', '-n', '-i', input, '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', 'scale=-2:' + profile.height, '-c:v', 'libx264', '-preset', 'medium',
      '-b:v', profile.bitrate + 'k', '-maxrate', Math.round(profile.bitrate * 1.1) + 'k',
      '-bufsize', profile.bitrate * 2 + 'k', '-pix_fmt', 'yuv420p',
      '-force_key_frames', 'expr:gte(t,n_forced*6)', '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', '128k', '-f', 'hls', '-hls_time', '6',
      '-hls_playlist_type', 'vod', '-hls_flags', 'independent_segments',
      '-hls_segment_filename', path.join(variant, 'segment_%05d.ts'), path.join(variant, 'index.m3u8')])
    await validatePlaylist(path.join(variant, 'index.m3u8'))
  }
  const master = ['#EXTM3U', '#EXT-X-VERSION:3', ...selected.flatMap(({ height, bitrate }) => [
    '#EXT-X-STREAM-INF:BANDWIDTH=' + Math.ceil((bitrate * 1.1 + 128) * 1000),
    height + '/index.m3u8',
  ])].join('\n') + '\n'
  await writeFile(path.join(directory, 'master.m3u8'), master, { flag: 'wx' })
  await runFfmpeg(['-nostdin', '-n', '-i', input, '-frames:v', '1', '-vf', 'scale=480:-2', path.join(directory, 'thumbnail.jpg')])
  return { directory, master: path.join(directory, 'master.m3u8') }
}
