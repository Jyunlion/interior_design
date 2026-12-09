import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'

function mockFetch(response: Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows online when the backend health check succeeds', async () => {
    mockFetch(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))
    render(<App />)
    expect(await screen.findByText('後端已連線')).toBeInTheDocument()
  })

  it('shows offline when the backend health check fails', async () => {
    mockFetch(new Response('', { status: 500 }))
    render(<App />)
    expect(await screen.findByText('後端未連線')).toBeInTheDocument()
  })
})
