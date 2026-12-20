export const authorizePlayback = async () => ({
  url: 'https://stream.cdn.example/manifest.m3u8?token=temporary',
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  streamVariants: [{ quality: '1080p', url: 'https://stream.cdn.example/1080.m3u8?token=temporary' }],
  subtitleTracks: [{ language: 'en', label: 'English', url: 'https://subtitles.cdn.example/en.vtt?token=temporary' }],
})
