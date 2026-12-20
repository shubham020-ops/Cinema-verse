import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  esbuild: false,
  build: { minify: 'terser', cssMinify: false },
  test: { environment: 'jsdom', setupFiles: './src/testSetup.js', css: true, include: ['src/**/*.test.{js,jsx}'] },
})
