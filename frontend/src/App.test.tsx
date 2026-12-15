import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.pushState({}, '', '/')
  })

  it('sends a signed-out designer to the login page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ authenticated: false })))
    render(<App />)
    expect(await screen.findByRole('button', { name: '登入' })).toBeInTheDocument()
  })

  it('shows the case list once signed in', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/auth/me')) {
        return Promise.resolve(jsonResponse({ authenticated: true }))
      }
      if (url.includes('/api/day-reminders')) {
        return Promise.resolve(jsonResponse({ crews: [], appointments: [], crewRequests: [] }))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    expect(await screen.findByText('還沒有案件，先新增一個吧。')).toBeInTheDocument()
  })

  it('opens a client share link through its lazily loaded page without a designer session check', async () => {
    window.history.pushState({}, '', '/s/abc')
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/share/abc')) {
        return Promise.resolve(jsonResponse({ kind: 'meeting', case: { name: '王先生 信義區住宅', address: '', clientName: '王先生' }, meeting: { id: 1, caseId: 1, heldOn: '2026-12-10', title: '丈量討論', attendees: '', notes: '確認櫃體尺寸', decisions: [], photos: [], createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z' } }))
      }
      return Promise.resolve(jsonResponse({}))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    expect(await screen.findByText(/王先生 信義區住宅/)).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([input]) => String(input))).not.toContain('/api/auth/me')
  })
})
