import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { settleEffects } from '../../test/settle.ts'
import PeerShareCard from './PeerShareCard.tsx'
import { heldServer } from '../../test/heldServer.ts'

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
    await waitFor(() => expect(screen.getByRole('link', { name: '預覽同業畫面' })).toHaveAttribute('href', expect.stringContaining('/s/second')))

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

describe('PeerShareCard while the saved link is still loading', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers no new link until it knows whether there is one, so a late answer cannot hide a fresh link', async () => {
    const api = heldServer({ 'GET /cases/7/peer-link': { body: { token: '' } } })
    const release = api.hold('GET /cases/7/peer-link')
    render(<PeerShareCard caseId={7} caseName="林宅" />)
    await settleEffects()
    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '產生同業唯讀連結' })).not.toBeInTheDocument()
    release()
    expect(await screen.findByRole('button', { name: '產生同業唯讀連結' })).toBeInTheDocument()
  })

  it('still offers a new link when loading the saved one failed', async () => {
    heldServer({ 'GET /cases/7/peer-link': { status: 500, body: {} } })
    render(<PeerShareCard caseId={7} caseName="林宅" />)
    expect(await screen.findByRole('button', { name: '產生同業唯讀連結' })).toBeInTheDocument()
    expect(screen.queryByText('載入中…')).not.toBeInTheDocument()
    expect(screen.getByRole('alert').closest('details')).toHaveAttribute('open')
  })

  it('stays folded and says whether a link is out', async () => {
    heldServer({ 'GET /cases/7/peer-link': { body: { token: 'existing' } } })
    render(<PeerShareCard caseId={7} caseName="林宅" />)
    expect((await screen.findByText('連結使用中')).closest('details')).not.toHaveAttribute('open')
  })
})

describe('PeerShareCard scrolling', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('brings a new link into view but leaves the page alone when the link was already there', async () => {
    const revealed = vi.fn()
    Element.prototype.scrollIntoView = revealed
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ token: 'existing' }))))
    const { unmount } = render(<PeerShareCard caseId={7} caseName="林宅" />)
    await screen.findByRole('link', { name: '預覽同業畫面' })
    await settleEffects()
    expect(revealed).not.toHaveBeenCalled()
    unmount()

    vi.stubGlobal('fetch', vi.fn((_: RequestInfo | URL, init?: RequestInit) => Promise.resolve(jsonResponse({ token: init?.method === 'POST' ? 'new' : '' }))))
    render(<PeerShareCard caseId={7} caseName="林宅" />)
    fireEvent.click(await screen.findByRole('button', { name: '產生同業唯讀連結' }))
    await screen.findByRole('link', { name: '預覽同業畫面' })
    await vi.waitFor(() => expect(revealed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ block: 'nearest' })))
  })
})
