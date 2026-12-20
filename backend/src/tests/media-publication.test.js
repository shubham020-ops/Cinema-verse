import { describe, expect, it, vi } from 'vitest'
import { publishHls } from '../services/mediaPublication.service.js'

vi.mock('node:fs/promises', () => ({
  stat: vi.fn(async () => ({ size: 100 })),
  readdir: vi.fn(async (directory) => directory.endsWith('720')
    ? [{ name: 'segment_00000.ts', isFile: () => true, isDirectory: () => false }]
    : [
      { name: 'master.m3u8', isFile: () => true, isDirectory: () => false },
      { name: '720', isFile: () => false, isDirectory: () => true },
    ]),
}))
vi.mock('node:fs', () => ({ createReadStream: vi.fn(() => 'fixture stream') }))

const config = {
  STORAGE_ENDPOINT: 'https://storage.example.invalid', STORAGE_BUCKET: 'fixture',
  STORAGE_ACCESS_KEY: true, STORAGE_SECRET_KEY: true, MEDIA_CDN_BASE_URL: 'https://cdn.example.invalid',
}

describe('media publication', () => {
  it('uploads the master after its segments and returns the CDN reference', async () => {
    const client = { send: vi.fn(async () => ({})) }
    const result = await publishHls({ master: 'output/master.m3u8', config, client })
    expect(client.send).toHaveBeenCalledTimes(2)
    expect(client.send.mock.calls.at(-1)[0].input.Key).toBe(result.prefix + 'master.m3u8')
    expect(result.url).toBe('https://cdn.example.invalid/' + result.prefix + 'master.m3u8')
  })

  it('propagates upload failures', async () => {
    const client = { send: vi.fn(async () => { throw new Error('unavailable') }) }
    await expect(publishHls({ master: 'output/master.m3u8', config, client })).rejects.toThrow('unavailable')
    expect(client.send).toHaveBeenCalledTimes(1)
  })
})
