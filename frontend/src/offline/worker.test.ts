import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeCacheStorage } from '../test/cacheStorage.ts'
import { keptAnswers, keptAtHeader, keptPhotos, mayBeKeptHeader } from './names.ts'
import { createWorker, waits, type Shell } from './worker.ts'

const origin = 'http://app.test'
const shell: Shell = { id: 'one', entry: '/assets/index-1.js', files: ['/assets/index-1.js', '/assets/core-1.js'] }
const page = `<script src="${shell.entry}"></script>`

type Answer = () => Response | Promise<Response>

function setUp(answers: Record<string, Answer>, { caches = new FakeCacheStorage(), using = shell } = {}) {
  let time = Date.parse('2026-12-24T06:05:00Z')
  const network = { up: true }
  const asked: string[] = []
  const fetch = vi.fn(async (request: RequestInfo | URL) => {
    const path = (request instanceof Request ? request.url : String(request)).replace(origin, '')
    asked.push(path)
    if (!network.up) {
      throw new TypeError('Failed to fetch')
    }
    return answers[path]?.() ?? new Response('', { status: 404 })
  })
  const work: Promise<unknown>[] = []
  const worker = createWorker({ shell: using, origin, caches: caches as unknown as CacheStorage, fetch, now: () => time })
  const send = (path: string, init: RequestInit = {}, mode = 'cors') => {
    const request = new Request(origin + path, init)
    Object.defineProperty(request, 'mode', { value: mode })
    return worker.answer(request, (more) => work.push(more))
  }
  const get = async (path: string, mode?: string) => {
    const response = await send(path, { headers: { [mayBeKeptHeader]: '1' } }, mode)
    return response && { body: await response.clone().text(), at: response.headers.get(keptAtHeader), status: response.status }
  }
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(waits.trim)
    await Promise.all(work)
  }
  const wrote = (method: string, path: string) => worker.wrote(new Request(origin + path, { method }))
  return { worker, caches, network, asked, get, send, settle, wrote, pass: (ms: number) => (time += ms) }
}

const json = (value: unknown, status = 200) => () => new Response(JSON.stringify(value), { status })
const shellAnswers = { '/index.html': () => new Response(page), '/assets/index-1.js': () => new Response('index'), '/assets/core-1.js': () => new Response('core') }

describe('offline worker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens the app and its files without a connection once it is installed', async () => {
    const { worker, network, get } = setUp({ ...shellAnswers, '/cases/4': () => new Response('newest page') })
    await worker.install()
    expect((await get('/cases/4', 'navigate'))?.body).toBe('newest page')
    network.up = false
    expect((await get('/cases/4', 'navigate'))?.body).toBe(page)
    expect((await get('/assets/core-1.js'))?.body).toBe('core')
  })

  it('never answers for client links, their data, downloads or writes', async () => {
    const { worker, send } = setUp(shellAnswers)
    await worker.install()
    expect(send('/s/token', {}, 'navigate')).toBeNull()
    expect(send('/api/share/token')).toBeNull()
    expect(send('/api/share/token/photos/3?size=thumb')).toBeNull()
    expect(send('/api/export', {}, 'navigate')).toBeNull()
    expect(send('/api/cases', { method: 'POST' })).toBeNull()
    expect(send('/api/auth/me')).toBeNull()
  })

  it('refuses to install while the server still answers with another version', async () => {
    const { worker, caches } = setUp({ ...shellAnswers, '/index.html': () => new Response('<script src="/assets/index-0.js"></script>') })
    await expect(worker.install()).rejects.toThrow('between two versions')
    expect(caches.paths('shell-one')).toEqual([])
    const missing = setUp({ ...shellAnswers, '/assets/core-1.js': () => new Response('', { status: 404 }) })
    await expect(missing.worker.install()).rejects.toThrow('/assets/core-1.js answered 404')
    expect(missing.caches.paths('shell-one')).not.toContain('/index.html')
  })

  it('takes unchanged files from the version before, then keeps only its own files and no answers of the old version', async () => {
    const first = setUp({ ...shellAnswers, '/api/cases': json([]) })
    await first.worker.install()
    await first.get('/api/cases')
    await first.settle()
    const using = { id: 'two', entry: '/assets/index-2.js', files: ['/assets/index-2.js', '/assets/core-1.js'] }
    const second = setUp({ '/index.html': () => new Response(using.entry), '/assets/index-2.js': () => new Response('new') }, { caches: first.caches, using })
    await second.worker.install()
    expect(second.asked).toEqual(['/index.html', '/assets/index-2.js'])
    await second.worker.activate()
    expect(await first.caches.keys()).toEqual([keptPhotos, 'shell-two'])
  })

  it('always shows fresh answers online and labels a kept one with its time', async () => {
    let name = '舊名'
    const { network, get, settle, pass } = setUp({ '/api/cases/4': () => new Response(JSON.stringify({ name, summary: { expenseTotal: 5 } })) })
    expect(await get('/api/cases/4')).toMatchObject({ body: '{"name":"舊名","summary":{"expenseTotal":5}}', at: null })
    name = '新名'
    expect((await get('/api/cases/4'))?.body).toContain('新名')
    await settle()
    network.up = false
    pass(3 * 60 * 60_000)
    expect(await get('/api/cases/4')).toMatchObject({ body: '{"name":"新名","summary":{}}', at: '2026-12-24T14:05' })
  })

  it('fails as before for data that is not kept or older than seven days', async () => {
    const { network, get, settle, pass } = setUp({ '/api/cases': json([]), '/api/cases/4/quotes': json([]) })
    await get('/api/cases')
    await settle()
    expect(await get('/api/cases/4/quotes')).toBeNull()
    network.up = false
    await expect(get('/api/cases/9')).rejects.toThrow('Failed to fetch')
    pass(7 * 24 * 60 * 60_000 + 60_000)
    await expect(get('/api/cases')).rejects.toThrow('Failed to fetch')
  })

  it('gives a kept answer only to a page that can say how old it is', async () => {
    const { network, get, send, settle } = setUp({ '/api/cases': json([]) })
    await get('/api/cases')
    await settle()
    network.up = false
    await expect(send('/api/cases')).rejects.toThrow('Failed to fetch')
  })

  it('falls back to kept answers on a hanging connection, but never to ones from before the last save', async () => {
    let slow = false
    const answers = { '/api/cases': () => (slow ? new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('"late"')), 12_000)) : new Response('"kept"')) }
    const { get, settle, wrote, pass } = setUp(answers)
    await get('/api/cases')
    await settle()
    slow = true
    const hanging = get('/api/cases')
    await vi.advanceTimersByTimeAsync(waits.answer)
    expect(await hanging).toMatchObject({ body: '"kept"', at: '2026-12-24T14:05' })
    const next = get('/api/cases')
    await vi.advanceTimersByTimeAsync(waits.answerWhenHanging)
    expect(await next).toMatchObject({ body: '"kept"' })
    await vi.advanceTimersByTimeAsync(20_000)

    pass(60_000)
    await wrote('POST', '/api/cases/4/todos')
    const afterSaving = get('/api/cases')
    await vi.advanceTimersByTimeAsync(12_000)
    expect(await afterSaving).toMatchObject({ body: '"late"', at: null })
  })

  it('answers a server error as it is', async () => {
    let status = 200
    const { get, settle } = setUp({ '/api/cases': () => new Response('[]', { status }) })
    await get('/api/cases')
    await settle()
    status = 503
    expect(await get('/api/cases')).toMatchObject({ status: 503, at: null })
  })

  it.each(['/api/auth/logout', '/api/auth/logout-all', '/api/auth/login'])('forgets everything on %s, also answers still under way', async (path) => {
    let finish: (response: Response) => void = () => undefined
    const { caches, send, get, settle, wrote } = setUp({
      '/api/cases': json([]),
      '/api/photos/3?size=thumb': () => new Response('photo'),
      '/api/crew-contacts': () => new Promise<Response>((resolve) => (finish = resolve)),
    })
    await get('/api/cases')
    await get('/api/photos/3?size=thumb')
    await settle()
    expect(caches.paths(keptPhotos)).toEqual(['/api/photos/3?size=thumb'])
    const underWay = send('/api/crew-contacts')
    await wrote('POST', path)
    expect(await caches.keys()).toEqual([])
    finish(new Response('[]'))
    await underWay
    await settle()
    expect(caches.paths(keptAnswers)).toEqual([])
  })

  it.each([0, 1, 2, 3, 4, 5, 6])('tidying up that is under way when signing out leaves no store behind (%i steps in)', async (steps) => {
    const { caches, get, settle, wrote } = setUp({ '/api/cases': json([]), '/api/photos/3?size=thumb': () => new Response('photo') })
    await get('/api/cases')
    await get('/api/photos/3?size=thumb')
    await vi.advanceTimersByTimeAsync(waits.trim - 1)
    vi.advanceTimersByTime(1)
    for (let step = 0; step < steps; step++) {
      await Promise.resolve()
    }
    await wrote('POST', '/api/auth/logout')
    await settle()
    expect(await caches.keys()).toEqual([])
  })

  it('forgets everything when the server says the login ended', async () => {
    let status = 200
    const { caches, get, settle } = setUp({ '/api/cases': () => new Response('[]', { status }) })
    await get('/api/cases')
    await settle()
    status = 401
    expect((await get('/api/cases'))?.status).toBe(401)
    await settle()
    expect(await caches.keys()).toEqual([])
  })

  it('forgets a deleted case', async () => {
    const { caches, get, settle, wrote } = setUp({ '/api/cases/4': json({}), '/api/cases/4/todos': json([]), '/api/cases/44': json({}) })
    for (const path of ['/api/cases/4', '/api/cases/4/todos', '/api/cases/44']) {
      await get(path)
    }
    await settle()
    await wrote('DELETE', '/api/cases/4/todos')
    expect(caches.paths(keptAnswers)).toHaveLength(3)
    await wrote('DELETE', '/api/cases/4')
    expect(caches.paths(keptAnswers)).toEqual(['/api/cases/44'])
  })

  it('keeps nothing of the sample case', async () => {
    const { caches, get, network, settle } = setUp({
      '/api/cases/9/todos': json([]),
      '/api/cases/9': json({ id: 9, sample: true }),
      '/api/cases/9/schedule': json([]),
      '/api/cases': json([{ id: 9, sample: true }, { id: 4 }]),
      '/api/cases/4': json({ id: 4 }),
    })
    for (const path of ['/api/cases/9/todos', '/api/cases/9', '/api/cases/9/schedule', '/api/cases', '/api/cases/4']) {
      await get(path)
      await settle()
    }
    expect(caches.paths(keptAnswers)).toEqual(['/api/cases', '/api/cases/4'])
    network.up = false
    expect((await get('/api/cases'))?.body).toBe('[{"id":4}]')
  })

  it('works as before when the phone refuses to store anything', async () => {
    const refused = { open: () => Promise.reject(new DOMException('full', 'QuotaExceededError')), match: () => Promise.reject(new Error('refused')), keys: async () => [], delete: async () => false }
    const { get, settle, worker } = setUp({ ...shellAnswers, '/api/cases': json([]) }, { caches: refused as unknown as FakeCacheStorage })
    await expect(worker.install()).rejects.toThrow('full')
    expect((await get('/api/cases'))?.body).toBe('[]')
    await settle()
  })
})
