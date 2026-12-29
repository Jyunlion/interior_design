import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { loadFirstPage } from './firstPage.ts'
import { SharePage } from './sharePage.ts'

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

  it('shows a not-found screen with a way home for an unknown designer route', async () => {
    window.history.pushState({}, '', '/zzz')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ authenticated: true })))
    await loadFirstPage('/zzz')
    render(<App />)
    expect(await screen.findByRole('heading', { name: '找不到這個頁面' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '回首頁' })).toHaveAttribute('href', '/')
  })

  it('asks for a new link on an unknown share path without linking to designer pages', async () => {
    window.history.pushState({}, '', '/s/abc/zzz')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ authenticated: false })))
    render(<App />)
    expect(await screen.findByText(/請向設計師索取新的連結/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows the case list once signed in', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/auth/me')) {
        return Promise.resolve(jsonResponse({ authenticated: true }))
      }
      if (url.includes('/api/day-reminders')) {
        return Promise.resolve(jsonResponse({ crews: [], appointments: [] }))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    expect(await screen.findByRole('link', { name: '新客人來了，先記下來' })).toHaveAttribute('href', '/cases/new')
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
    await SharePage.preload()
    render(<App />)
    expect(await screen.findByText(/王先生 信義區住宅/)).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([input]) => String(input))).not.toContain('/api/auth/me')
  })
})
