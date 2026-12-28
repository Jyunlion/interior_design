import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './client.ts'
import { probablySignedIn, rememberSignedIn } from '../lib/sessionHint.ts'
import { casePageApi } from './casePage.ts'
import { photosApi } from './photos.ts'
import { ApiError, errorMessage, isRetryableError, prefetch } from './request.ts'

describe('api request errors', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reports a dropped connection as an unstable network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const failure = await api.listCases().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(ApiError)
    expect(errorMessage(failure)).toBe('網路不穩，請稍後再試')
    expect(isRetryableError(failure)).toBe(true)
  })

  it('reports a gateway error page as an unstable network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 })))
    const failure = await api.listCases().catch((error: unknown) => error)
    expect(errorMessage(failure)).toBe('網路不穩，請稍後再試')
    expect(isRetryableError(failure)).toBe(true)
  })

  it('keeps the server message for client errors and does not retry them', async () => {
    const body = JSON.stringify({ error: 'invalid', message: '照片格式不支援' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 400, headers: { 'Content-Type': 'application/json' } })))
    const failure = await photosApi.uploadPhoto(1, new File(['x'], 'a.jpg', { type: 'image/jpeg' })).catch((error: unknown) => error)
    expect(errorMessage(failure)).toBe('照片格式不支援')
    expect(isRetryableError(failure)).toBe(false)
  })
})

function jsonFetch() {
  let calls = 0
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    calls += 1
    const body = init?.method === 'GET' ? { url: String(input), call: calls } : {}
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  })
}

function getCalls(fetchMock: ReturnType<typeof jsonFetch>): string[] {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'GET').map(([input]) => String(input))
}

describe('shared GET requests', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('sends one request when sibling screens ask for the same data at the same time', async () => {
    const fetchMock = jsonFetch()
    vi.stubGlobal('fetch', fetchMock)
    const [first, second] = await Promise.all([api.clientTodos(1), api.clientTodos(1)])
    expect(first).toEqual(second)
    expect(getCalls(fetchMock)).toEqual(['/api/cases/1/client-todos'])
  })

  it('asks again once the earlier answer is back, so a reload sees fresh data', async () => {
    const fetchMock = jsonFetch()
    vi.stubGlobal('fetch', fetchMock)
    await casePageApi.listTodos(1)
    await casePageApi.listTodos(1)
    expect(getCalls(fetchMock)).toHaveLength(2)
  })

  it('does not reuse a read that started before a change was saved', async () => {
    const fetchMock = jsonFetch()
    vi.stubGlobal('fetch', fetchMock)
    const before = casePageApi.listTodos(1)
    await casePageApi.setTodoDone(5, true)
    const after = casePageApi.listTodos(1)
    expect(await after).not.toEqual(await before)
    expect(getCalls(fetchMock)).toHaveLength(2)
  })

  it('does not reuse a read that started while a change was being saved', async () => {
    const fetchMock = jsonFetch()
    vi.stubGlobal('fetch', fetchMock)
    const saving = casePageApi.setTodoDone(5, true)
    const during = casePageApi.listTodos(1)
    await saving
    const after = casePageApi.listTodos(1)
    await Promise.all([during, after])
    expect(getCalls(fetchMock)).toHaveLength(2)
  })

  it('hands a prefetched answer to the screen that mounts right after, and fetches again later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const fetchMock = jsonFetch()
    vi.stubGlobal('fetch', fetchMock)
    prefetch(() => {
      api.listQuotes(1)
    })
    await vi.waitFor(() => expect(getCalls(fetchMock)).toHaveLength(1))
    await api.listQuotes(1)
    await api.listQuotes(1)
    expect(getCalls(fetchMock)).toHaveLength(1)

    vi.setSystemTime(Date.now() + 6000)
    await api.listQuotes(1)
    expect(getCalls(fetchMock)).toHaveLength(2)
  })

  it('drops prefetched answers once anything is saved', async () => {
    const fetchMock = jsonFetch()
    vi.stubGlobal('fetch', fetchMock)
    prefetch(() => {
      api.listQuotes(1)
    })
    await api.listQuotes(1)
    await casePageApi.createTodo(1, { title: '量窗', dueOn: '', forClient: false })
    await api.listQuotes(1)
    expect(getCalls(fetchMock)).toHaveLength(2)
  })

  it('does not keep a failed prefetch, so the screen retries on its own', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    prefetch(() => {
      api.listQuotes(1)
    })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await vi.waitFor(async () => expect(await api.listQuotes(1)).toEqual([]))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('signed-in hint', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  function authFetch(authenticated: boolean) {
    return vi.fn(() => Promise.resolve(new Response(JSON.stringify({ authenticated }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  }

  it('remembers a successful login and forgets it on logout', async () => {
    vi.stubGlobal('fetch', authFetch(true))
    await api.login('pw')
    expect(probablySignedIn()).toBe(true)
    await api.logout()
    expect(probablySignedIn()).toBe(false)
  })

  it('forgets the hint when the session check says signed out', async () => {
    rememberSignedIn(true)
    vi.stubGlobal('fetch', authFetch(false))
    await api.me()
    expect(probablySignedIn()).toBe(false)
  })
})
