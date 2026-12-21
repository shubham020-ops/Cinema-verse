import { sharedAliases } from '../shared/vite.config.js'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: sharedAliases },
  esbuild: false,
  build: { minify: 'terser', cssMinify: false },
})
