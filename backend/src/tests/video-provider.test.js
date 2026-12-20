import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createVideoProvider } from '../services/videoProvider.js'

const allowlist = 'stream.cdn.example,subtitles.cdn.example'

describe('licensed playback provider boundary', () => {
  it('fails closed when a licensed provider is not configured', async () => {
    const provider = createVideoProvider({ VIDEO_PROVIDER_MODULE: '', MEDIA_ALLOWED_HOSTS: allowlist })
    await expect(provider.authorizePlayback({ title: {}, user: {}, asset: {} })).rejects.toMatchObject({ statusCode: 503, code: 'PLAYBACK_PROVIDER_UNAVAILABLE' })
  })

  it('loads an adapter and returns only short-lived allowlisted playback links', async () => {
    const provider = createVideoProvider({
      VIDEO_PROVIDER_MODULE: fileURLToPath(new URL('./video-provider.fixture.js', import.meta.url)),
      MEDIA_ALLOWED_HOSTS: allowlist,
    })
    const result = await provider.authorizePlayback({
      title: { id: 'title-id', title: 'Example', type: 'Movie', tmdbId: 1, streamUrl: 'never-forward-this' },
      user: { id: 'user-id', email: 'private@example.invalid', roles: ['USER'] },
      asset: { sourceUrl: 'https://source.cdn.example/original.m3u8' },
    })
    expect(result.url).toMatch(/^https:\/\/stream\.cdn\.example\/manifest/)
    expect(result.expiresAt).toBeTruthy()
    expect(result.subtitleTracks[0].url).toMatch(/^https:\/\/subtitles\.cdn\.example/)
    expect(JSON.stringify(result)).not.toContain('private@example.invalid')
    expect(JSON.stringify(result)).not.toContain('original.m3u8')
  })

  it('rejects provider links outside the configured HTTPS allowlist', async () => {
    const provider = createVideoProvider({
      VIDEO_PROVIDER_MODULE: fileURLToPath(new URL('./video-provider.fixture.js', import.meta.url)),
      MEDIA_ALLOWED_HOSTS: 'subtitles.cdn.example',
    })
    await expect(provider.authorizePlayback({ title: {}, user: {}, asset: {} })).rejects.toMatchObject({ statusCode: 422, code: 'MEDIA_HOST_NOT_ALLOWED' })
  })
})
