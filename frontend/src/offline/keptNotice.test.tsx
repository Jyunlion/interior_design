import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetSharedRequests, request } from '../api/request.ts'
import OfflineBanner from '../components/OfflineBanner.tsx'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { kept, leaveKept } from './keptData.ts'
import { outdatedMessage } from './keptCheck.ts'
import { KeptNotice } from './lazy.ts'
import { keptAtHeader, mayBeKeptHeader } from './names.ts'

type Reply = { body?: unknown; at?: string; status?: number }

const asked: string[] = []
let replies: Record<string, Reply | 'fails'> = {}

function reply(method: string, path: string, takesKept: boolean): Promise<Response> {
  asked.push(`${method} ${path}`)
  const answer = replies[`${method} ${path}`] ?? 'fails'
  if (answer === 'fails' || (answer.at && !takesKept)) {
    return Promise.reject(new TypeError('Failed to fetch'))
  }
  return Promise.resolve(new Response(JSON.stringify(answer.body ?? null), { status: answer.status ?? 200, headers: answer.at ? { [keptAtHeader]: answer.at } : {} }))
}

function connection(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  })
}

const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))

describe('kept data on a page', () => {
  beforeEach(async () => {
    await KeptNotice.preload()
    vi.useFakeTimers()
    asked.length = 0
    vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => reply(init.method ?? 'GET', url.replace('/api', ''), new Headers(init.headers).has(mayBeKeptHeader)))
    replies = { 'GET /cases': { body: [{ id: 1, summary: {} }], at: '2026-12-24T14:05' }, 'GET /cases/1': { body: { id: 1 }, at: '2026-12-23T09:30' } }
  })

  afterEach(() => {
    act(leaveKept)
    kept.visit = 0
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  async function showKept() {
    render(<OfflineBanner />, { wrapper: MemoryRouter })
    await act(async () => {
      await request('GET', '/cases')
      await request('GET', '/cases/1')
    })
    await flush()
    forgetSharedRequests()
  }

  it('says the time of the oldest kept answer while there is no connection', async () => {
    connection(false)
    await showKept()
    expect(screen.getByRole('status')).toHaveTextContent('12/23 09:30 的資料')
    expect(screen.queryByRole('button', { name: '更新' })).not.toBeInTheDocument()
    replies['GET /cases/1'] = { body: { id: 1 } }
    await act(async () => void (await request('GET', '/cases/1')))
    expect(screen.getByRole('status')).toHaveTextContent('12/24 14:05 的資料')
  })

  it('drops the label without touching the page when nothing changed, costs left out of the kept copy included', async () => {
    connection(false)
    await showKept()
    replies = { 'GET /cases': { body: [{ id: 1, summary: { expenseTotal: 8 } }] }, 'GET /cases/1': { body: { id: 1 } } }
    connection(true)
    await flush()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(kept.visit).toBe(0)
  })

  it('opens the page again when something changed, but waits while she is typing', async () => {
    connection(false)
    await showKept()
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    replies = { 'GET /cases': { body: [] }, 'GET /cases/1': { body: { id: 1 } } }
    connection(true)
    await flush()
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)))
    expect(kept.visit).toBe(0)
    expect(screen.getByRole('button', { name: '更新' })).toBeVisible()
    field.remove()
    await act(async () => void (await vi.advanceTimersByTimeAsync(2000)))
    expect(kept.visit).toBe(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('opens the page again when a part of it could not be read', async () => {
    connection(false)
    await showKept()
    await act(async () => void (await request('GET', '/leads').catch(() => undefined)))
    replies = { 'GET /cases': { body: [{ id: 1, summary: {} }] }, 'GET /cases/1': { body: { id: 1 } } }
    connection(true)
    await flush()
    expect(kept.visit).toBe(1)
  })

  it('never saves over data that changed since, saves when it did not, and lets quick records through', async () => {
    connection(false)
    await showKept()
    replies = { ...replies, 'PUT /cases/1': { body: {} }, 'POST /cases/1/quick-records': { body: {} } }
    await expect(request('PUT', '/cases/1', {})).rejects.toThrow('網路不穩')
    await expect(request('POST', '/cases/1/quick-records', {})).resolves.toEqual({})
    replies = { ...replies, 'GET /cases': { body: [{ id: 1, summary: {} }] }, 'GET /cases/1': { body: { id: 1, name: '改過' } } }
    await expect(request('PUT', '/cases/1', {})).rejects.toThrow(outdatedMessage)
    expect(asked).not.toContain('PUT /cases/1')
    replies['GET /cases/1'] = { body: { id: 1 } }
    await act(async () => void (await request('PUT', '/cases/1', {})))
    expect(asked).toContain('PUT /cases/1')
    expect(kept.since).toBe('')
  })

  it('says a page needs a connection only when there is none', async () => {
    connection(false)
    await expect(request('GET', '/quotes/1')).rejects.toThrow('這裡要連線才看得到')
    connection(true)
    await expect(request('GET', '/quotes/1')).rejects.toThrow('網路不穩，請稍後再試')
  })

  it('empties the phone when a login ends', () => {
    const deleted = vi.fn(() => Promise.resolve(true))
    vi.stubGlobal('caches', { delete: deleted })
    rememberSignedIn(true)
    expect(deleted).not.toHaveBeenCalled()
    rememberSignedIn(false)
    expect(deleted.mock.calls).toEqual([['kept-answers'], ['kept-photos']])
  })
})
