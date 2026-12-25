import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeCacheStorage } from '../test/cacheStorage.ts'
import { keptAnswers } from './names.ts'

type Registered = { script: string } | undefined

function setUpBrowser({ off = false, registrationsToRemove = 1, failing = 0, controlled = true } = {}) {
  const caches = new FakeCacheStorage()
  const asked: string[] = []
  const registered: string[] = []
  let registration: Registered = controlled ? { script: '/sw.js' } : undefined
  const answers = { off }
  const workers = {
    controller: controlled ? {} : null,
    oncontrollerchange: null as (() => void) | null,
    getRegistration: async () => registration,
    register: async (script: string) => {
      registered.push(script)
      if (script === '/sw.js') {
        return
      }
      if (registered.length <= failing) {
        throw new TypeError('Failed to fetch')
      }
      if (registered.filter((path) => path !== '/sw.js').length - failing >= registrationsToRemove) {
        registration = undefined
        caches.named.clear()
      }
    },
  }
  vi.stubEnv('PROD', true)
  vi.stubGlobal('caches', caches)
  vi.stubGlobal('navigator', { onLine: true, serviceWorker: workers })
  vi.stubGlobal('fetch', async (path: string, { method = 'GET' }: RequestInit = {}) => {
    asked.push(`${method} ${path}`)
    return method === 'HEAD' ? new Response(null, { headers: answers.off ? { 'X-Offline-App': 'off' } : {} }) : new Response('[]')
  })
  return { caches, asked, registered, answers, workers, removals: () => registered.filter((path) => path !== '/sw.js') }
}

const listening: [EventTarget, string, EventListenerOrEventListenerObject][] = []

function rememberListeners(target: EventTarget) {
  const listen = target.addEventListener.bind(target)
  vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
    if (listener) {
      listening.push([target, type, listener])
      listen(type, listener, options)
    }
  })
}

async function open() {
  vi.resetModules()
  await (await import('./setUp.ts')).setUpOffline()
  await vi.advanceTimersByTimeAsync(0)
}

describe('offline set up', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    rememberListeners(document)
    rememberListeners(window)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    listening.splice(0).forEach(([target, type, listener]) => target.removeEventListener(type, listener))
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    localStorage.clear()
  })

  it('stores data for later and leaves the worker alone while offline support is on', async () => {
    const { asked, registered } = setUpBrowser()
    await open()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(asked).toContain('GET /api/cases')
    expect(registered).toEqual(['/sw.js'])
  })

  it('asks for the removal again until the old worker is gone, and reads nothing for later', async () => {
    const { asked, caches, removals } = setUpBrowser({ off: true, registrationsToRemove: 3 })
    await open()
    expect(removals()).toHaveLength(1)
    expect(await caches.keys()).toEqual([keptAnswers])
    await vi.advanceTimersByTimeAsync(120_000)
    expect(new Set(removals()).size).toBe(3)
    expect(await caches.keys()).toEqual([])
    expect(asked.filter((path) => path.startsWith('GET'))).toEqual([])
  })

  it('goes on when the connection drops during the removal', async () => {
    const { removals, caches } = setUpBrowser({ off: true, failing: 2 })
    await open()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(removals().length).toBeGreaterThan(1)
    expect(await caches.keys()).toEqual([])
  })

  it.each([
    ['coming back to the app', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['regaining the connection', () => window.dispatchEvent(new Event('online'))],
  ])('clears an app that was already open on %s, without touching what waits to be sent', async (_, back) => {
    const { answers, caches, removals } = setUpBrowser()
    await open()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(removals()).toEqual([])
    localStorage.setItem('quick-draft', 'not sent yet')
    answers.off = true
    back()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(removals()).toHaveLength(1)
    expect(await caches.keys()).toEqual([])
    expect(localStorage.getItem('quick-draft')).toBe('not sent yet')
  })
})
