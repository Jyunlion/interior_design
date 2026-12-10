import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SiteBanner from './SiteBanner.tsx'

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('SiteBanner', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.title = ''
  })

  it('shows the site label and marks the tab title', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ status: 'ok', siteLabel: '測試站' })))
    document.title = '室內設計'
    render(<SiteBanner />)
    expect(await screen.findByRole('status')).toHaveTextContent('測試站')
    await vi.waitFor(() => expect(document.title).toBe('【測試站】室內設計'))
  })

  it('shows nothing on the production site', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'ok' }))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(<SiteBanner />)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.anything()))
    expect(container).toBeEmptyDOMElement()
  })
})
