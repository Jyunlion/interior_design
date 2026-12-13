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
})
