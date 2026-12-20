import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/tests/**/*.integration.test.js'],
    testTimeout: 15000,
  },
})
