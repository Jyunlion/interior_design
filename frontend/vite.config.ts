import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { firstLoadGroups } from './codeSplitting.ts'

export default defineConfig({
  plugins: [react()],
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
  },
})
