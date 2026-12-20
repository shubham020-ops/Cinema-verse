import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/tests/**/*.test.js'],
    exclude: ['**/*.integration.test.js'],
    testTimeout: 15000,
  },
})
