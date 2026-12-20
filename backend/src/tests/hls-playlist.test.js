import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFile, stat } from 'node:fs/promises'
import { validatePlaylist } from '../services/hlsTranscode.service.js'

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(), stat: vi.fn(), mkdir: vi.fn(), mkdtemp: vi.fn(), writeFile: vi.fn(),
}))

describe('HLS playlist validation', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('checks that every segment exists and contains data', async () => {
    readFile.mockResolvedValue('#EXTM3U\n#EXTINF:6,\nsegment_00000.ts\n#EXT-X-ENDLIST\n')
    stat.mockResolvedValue({ isFile: () => true, size: 100 })
    await expect(validatePlaylist('index.m3u8')).resolves.toBe(1)
    expect(stat).toHaveBeenCalledOnce()
  })

  it('rejects unfinished playlists and empty segments', async () => {
    readFile.mockResolvedValueOnce('#EXTM3U\n#EXTINF:6,\nsegment.ts\n')
    await expect(validatePlaylist('index.m3u8')).rejects.toThrow('incomplete')
    readFile.mockResolvedValue('#EXTM3U\n#EXTINF:6,\nsegment.ts\n#EXT-X-ENDLIST\n')
    stat.mockResolvedValue({ isFile: () => true, size: 0 })
    await expect(validatePlaylist('index.m3u8')).rejects.toThrow('empty')
  })
})
