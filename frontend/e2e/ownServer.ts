import { spawn, type ChildProcess } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { designerPassword } from './designer.ts'

const builtSite = resolve(import.meta.dirname, '../dist')
const serverBinary = join(tmpdir(), `interior-design-e2e-${process.env.E2E_PORT}`)

function freePort(): Promise<number> {
  return new Promise((done) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const address = probe.address()
      probe.close(() => done(typeof address === 'object' && address ? address.port : 0))
    })
  })
}

function renameAssets(site: string, version: string) {
  const assets = join(site, 'assets')
  const names = new Set(readdirSync(assets).filter((name) => /\.(js|css)$/.test(name)))
  const renamed = (name: string) => name.replace(/\.(\w+)$/, `-${version}.$1`)
  const files = [...names].map((name) => join(assets, name))
  for (const file of [...files, join(site, 'index.html'), join(site, 'sw.js'), join(site, '.vite/manifest.json')]) {
    const text = readFileSync(file, 'utf8').replace(/[\w-]+\.(?:js|css)/g, (name) => (names.has(name) ? renamed(name) : name))
    writeFileSync(file, file.endsWith('sw.js') ? text.replace(/(\bid:\s*[`"'])\w{12}/, `$1${version}`) : text)
  }
  for (const name of names) {
    renameSync(join(assets, name), join(assets, renamed(name)))
  }
}

export async function ownServer() {
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  const folder = mkdtempSync(join(tmpdir(), 'own-server-'))
  const site = join(folder, 'site')
  let running: ChildProcess | null = null

  function deploy({ version = 1, worker = true } = {}) {
    rmSync(site, { recursive: true, force: true })
    cpSync(builtSite, site, { recursive: true })
    if (version > 1) {
      renameAssets(site, `version${version}`)
    }
    if (!worker) {
      rmSync(join(site, 'sw.js'))
    }
  }

  async function start(env: Record<string, string> = {}) {
    const started = spawn(serverBinary, {
      stdio: 'ignore',
      env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL, DESIGNER_PASSWORD: designerPassword, STATIC_DIR: site, DATA_DIR: join(folder, 'data'), ADDR: `127.0.0.1:${port}`, ...env },
    })
    running = started
    for (let tries = 0; tries < 100; tries++) {
      if (await fetch(`${url}/api/health`).then((response) => response.ok, () => false)) {
        return
      }
      await new Promise((done) => setTimeout(done, 100))
    }
    throw new Error('the server did not start')
  }

  async function stop() {
    const stopping = running
    running = null
    if (stopping) {
      await new Promise((done) => {
        stopping.once('exit', done)
        stopping.kill()
      })
    }
  }

  async function remove() {
    await stop()
    rmSync(folder, { recursive: true, force: true })
  }

  deploy()
  return { url, deploy, start, stop, remove }
}
