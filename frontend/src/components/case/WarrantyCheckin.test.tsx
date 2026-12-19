import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, WarrantyCheckin as WarrantyCheckinData } from '../../api/types.ts'
import WarrantyCheckin from './WarrantyCheckin.tsx'

const caseData = { id: 3, name: '信義區 陳宅', clientName: '王太太' } as Case
const warranty = { startsOn: '2025-12-30', endsOn: '2026-12-30', daysLeft: 11, status: 'expiring' as const }

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(data: WarrantyCheckinData) {
  const requests: { method: string; url: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      requests.push({ method: init?.method ?? 'GET', url })
      if (url.endsWith('/warranty-checkin-sent')) {
        return Promise.resolve(jsonResponse({ sentAt: '2026-12-19T02:00:00Z', progressToken: data.progressToken }))
      }
      if (url.endsWith('/progress-link')) {
        return Promise.resolve(jsonResponse({ token: 'tok123' }))
      }
      return Promise.resolve(jsonResponse(data))
    }),
  )
  return requests
}

function renderCheckin(onSent = vi.fn()) {
  render(
    <MemoryRouter>
      <WarrantyCheckin caseData={caseData} warranty={warranty} onSent={onSent} />
    </MemoryRouter>,
  )
  return onSent
}

describe('WarrantyCheckin', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers a LINE text with the progress link and records it as sent on tap', async () => {
    const requests = stubApi({ sentAt: null, progressToken: 'tok' })
    const onSent = renderCheckin()
    const link = await screen.findByRole('link', { name: '傳 LINE 邀業主檢查並報修' })
    const text = decodeURIComponent(link.getAttribute('href') ?? '')
    expect(text).toContain('2026/12/30 到期')
    expect(text).toContain('/s/tok')
    link.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(link)
    expect(await screen.findByText(/已在 .* 傳 LINE 邀業主檢查並報修/)).toBeInTheDocument()
    expect(requests).toContainEqual({ method: 'POST', url: '/api/cases/3/warranty-checkin-sent' })
    expect(onSent).toHaveBeenCalledOnce()
    expect(screen.queryByRole('link', { name: '傳 LINE 邀業主檢查並報修' })).not.toBeInTheDocument()
  })

  it('shows only the sent date when the check-in already went out', async () => {
    stubApi({ sentAt: '2026-12-15T02:00:00Z', progressToken: 'tok' })
    renderCheckin()
    expect(await screen.findByText(/已在 .* 傳 LINE 邀業主檢查並報修/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('creates the progress link first when there is none', async () => {
    stubApi({ sentAt: null, progressToken: '' })
    renderCheckin()
    fireEvent.click(await screen.findByRole('button', { name: '準備進度連結' }))
    expect(await screen.findByRole('link', { name: '傳 LINE 邀業主檢查並報修' })).toBeInTheDocument()
  })
})
