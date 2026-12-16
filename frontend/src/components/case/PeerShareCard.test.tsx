import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PeerShareCard from './PeerShareCard.tsx'

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('PeerShareCard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('creates, renews and stops the read-only link for other designers', async () => {
    const calls: string[] = []
    const tokens: Record<string, string> = { GET: '', POST: 'first', 'POST/renew': 'second', DELETE: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const key = String(input).endsWith('/renew') ? 'POST/renew' : method
        calls.push(`${method} ${String(input)}`)
        return Promise.resolve(jsonResponse({ token: tokens[key] }))
      }),
    )
    render(<PeerShareCard caseId={7} caseName="林宅" />)

    fireEvent.click(await screen.findByRole('button', { name: '產生同業唯讀連結' }))
    expect(await screen.findByRole('link', { name: '預覽同業畫面' })).toHaveAttribute('href', expect.stringContaining('/s/first'))
    expect(screen.getByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('請勿轉傳給業主')))

    fireEvent.click(screen.getByRole('button', { name: /重新產生連結/ }))
    expect(await screen.findByRole('link', { name: '預覽同業畫面' })).toHaveAttribute('href', expect.stringContaining('/s/second'))

    fireEvent.click(screen.getByRole('button', { name: '停用連結' }))
    expect(await screen.findByRole('button', { name: '產生同業唯讀連結' })).toBeInTheDocument()
    expect(calls).toEqual([
      'GET /api/cases/7/peer-link',
      'POST /api/cases/7/peer-link',
      'POST /api/cases/7/peer-link/renew',
      'DELETE /api/cases/7/peer-link',
    ])
  })
})
