import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { defineConfig, devices, type Project } from '@playwright/test'
import { designerPassword } from './e2e/designer.ts'

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer()
    server.once('error', fail)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => done(port))
    })
  })
}

const databaseURL = process.env.E2E_DATABASE_URL ?? ''
if (!databaseURL) {
  throw new Error('E2E_DATABASE_URL must point at a throwaway PostgreSQL database')
}

process.env.E2E_PORT ??= String(await freePort())
const port = process.env.E2E_PORT
const baseURL = `http://127.0.0.1:${port}`
const backendDir = resolve(import.meta.dirname, '../backend')
const databaseName = new URL(databaseURL).pathname.slice(1)
const serverBinary = join(tmpdir(), `interior-design-e2e-server-${databaseName}`)
process.env.E2E_SERVER_BINARY = serverBinary

const phone = { width: 390, height: 844 }

const chromiumProjects: Project[] = [
  { name: 'main', testIgnore: /studio-global.*\.spec\.ts$/ },
  { name: 'studio-global', testMatch: /studio-global.*\.spec\.ts$/, fullyParallel: false, workers: 1, dependencies: ['main'] },
]

const webkitProjects: Project[] = [{ name: 'webkit', grep: /@iphone/, use: { ...devices['iPhone 15'], viewport: phone } }]

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    viewport: phone,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  projects: process.env.E2E_BROWSER === 'webkit' ? webkitProjects : chromiumProjects,
  webServer: {
    command: `npm run build && go -C ${backendDir} build -o ${serverBinary} ./cmd/server && ${serverBinary}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      DATABASE_URL: databaseURL,
      DESIGNER_PASSWORD: designerPassword,
      STATIC_DIR: resolve(import.meta.dirname, 'dist'),
      DATA_DIR: join(tmpdir(), `interior-design-e2e-data-${databaseName}`),
      ADDR: `127.0.0.1:${port}`,
    },
  },
})
