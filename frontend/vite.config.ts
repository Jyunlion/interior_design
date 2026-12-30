import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { brotliAssets } from './brotliAssets.ts'
import { firstLoadGroups } from './codeSplitting.ts'
import { offlineShell } from './offlineShell.ts'

export default defineConfig({
  plugins: [react(), offlineShell(), brotliAssets()],
  build: {
    manifest: true,
    rolldownOptions: { output: { codeSplitting: { groups: firstLoadGroups() } } },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
  test: {
    environment: 'jsdom',
    isolate: false,
    sequence: { hooks: 'list' },
    setupFiles: ['./src/test/setup.ts'],
    exclude: [...configDefaults.exclude, 'e2e/**'],
    css: { include: [/\?raw$/] },
  },
})
