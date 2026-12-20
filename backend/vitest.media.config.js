import { defineConfig } from 'vitest/config'

export default defineConfig({
  envDir: false,
  test: { environment: 'node', include: ['src/tests/media-processing.test.js', 'src/tests/hls-playlist.test.js', 'src/tests/media-publication.test.js', 'src/tests/worker-health.test.js'] },
})
