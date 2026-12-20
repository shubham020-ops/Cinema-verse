import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { assertSafeMediaUrl } from '../security/mediaUrl.js'

function unavailable(message = 'Licensed playback delivery is not configured for this deployment.') {
  return Object.assign(new Error(message), { statusCode: 503, code: 'PLAYBACK_PROVIDER_UNAVAILABLE' })
}

function normalizePlayback(result, config) {
  if (!result || typeof result !== 'object' || typeof result.url !== 'string') throw unavailable('The playback provider returned an invalid response.')
  const expiresAt = new Date(result.expiresAt)
  const now = Date.now()
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= now || expiresAt.getTime() > now + 24 * 60 * 60 * 1000) throw unavailable('The playback provider returned an invalid expiry time.')
  const streamVariants = Array.isArray(result.streamVariants) ? result.streamVariants.slice(0, 20).map((item) => ({
    quality: String(item.quality || '').slice(0, 40),
    url: assertSafeMediaUrl(item.url, config),
  })) : []
  const subtitleTracks = Array.isArray(result.subtitleTracks) ? result.subtitleTracks.slice(0, 20).map((item) => ({
    language: String(item.language || 'en').slice(0, 20),
    label: String(item.label || item.language || 'Subtitles').slice(0, 80),
    url: assertSafeMediaUrl(item.url, config, 'subtitle'),
  })) : []

  return {
    url: assertSafeMediaUrl(result.url, config),
    expiresAt: expiresAt.toISOString(),
    streamVariants,
    subtitleTracks,
    audioTracks: Array.isArray(result.audioTracks) ? result.audioTracks.slice(0, 20).map((item) => ({
      label: String(item.label || item.name || '').slice(0, 80),
      language: String(item.language || '').slice(0, 20),
    })) : [],
  }
}

export function createVideoProvider(config) {
  let adapterPromise

  async function loadAdapter() {
    if (!config.VIDEO_PROVIDER_MODULE) throw unavailable()
    if (!adapterPromise) {
      const configuredPath = config.VIDEO_PROVIDER_MODULE
      let moduleUrl
      try {
        moduleUrl = configuredPath.startsWith('file:')
          ? new URL(configuredPath).href
          : pathToFileURL(isAbsolute(configuredPath) ? configuredPath : `${process.cwd()}/${configuredPath}`).href
      } catch {
        throw unavailable('The playback provider module path is invalid.')
      }
      adapterPromise = import(moduleUrl).then((loaded) => loaded.default || loaded.videoProvider || loaded).catch((cause) => {
        adapterPromise = undefined
        throw unavailable(`The playback provider could not be loaded: ${cause.message}`)
      })
    }
    const adapter = await adapterPromise
    if (typeof adapter?.authorizePlayback !== 'function') throw unavailable('The playback provider must export authorizePlayback().')
    return adapter
  }

  return {
    async authorizePlayback({ title, user, asset }) {
      const adapter = await loadAdapter()
      const result = await adapter.authorizePlayback({
        title: { id: title.id, tmdbId: title.tmdbId, type: title.type, title: title.title },
        user: { id: user.id, roles: user.roles || [] },
        asset,
      })
      return normalizePlayback(result, config)
    },
  }
}
