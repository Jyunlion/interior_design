import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Settlement, SettlementOverview, SettlementRecord } from '../api/types.ts'
import SettlementPage from './SettlementPage.tsx'

const settlement: Settlement = {
  quote: { version: 1, subtotal: 500000, discount: 0, total: 500000 },
  changes: [],
  addedTotal: 0,
  deductedTotal: 0,
  contractTotal: 500000,
  payments: [],
  paidTotal: 0,
  balance: 500000,
  retention: [],
  retentionHeld: 0,
  dueNow: 500000,
  designFees: [],
  designFeeTotal: 0,
  designPaidTotal: 0,
  designBalance: 0,
}

const confirmed: SettlementRecord = {
  id: 7,
  caseId: 3,
  version: 1,
  settlement,
  issuedAt: '2026-12-01T02:00:00Z',
  confirmedAt: '2026-12-02T02:00:00Z',
  confirmedBy: '王大明',
  signed: false,
  superseded: false,
  changed: true,
  shareToken: 'old',
}

const caseData = { id: 3, name: '信義區住宅', clientName: '王先生', summary: {} }

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function renderPage(overview: SettlementOverview, onIssue: () => SettlementRecord) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/settlement') && init?.method === 'POST') {
        return Promise.resolve(jsonResponse(onIssue()))
      }
      if (url.endsWith('/settlement')) {
        return Promise.resolve(jsonResponse(overview))
      }
      if (url.endsWith('/link-opens')) {
        return Promise.resolve(jsonResponse([]))
      }
      return Promise.resolve(jsonResponse(caseData))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/3/settlement']}>
      <Routes>
        <Route path="/cases/:caseId/settlement" element={<SettlementPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SettlementPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('warns when a confirmed settlement changed and issues a new version', async () => {
    const issue = vi.fn(() => ({ ...confirmed, id: 8, version: 2, confirmedAt: null, confirmedBy: '', changed: false, shareToken: 'new' }))
    renderPage({ ready: true, current: settlement, latest: confirmed }, issue)

    expect(await screen.findByText(/結算單已變動，需重新確認/)).toBeInTheDocument()
    expect(screen.queryByText('傳到 LINE')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '產生第 2 版結算單' }))
    expect(await screen.findByText('傳給業主確認結算金額')).toBeInTheDocument()
    expect(issue).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href')).toContain(encodeURIComponent('/s/new'))
  })

  it('explains that a confirmed quote comes first', async () => {
    renderPage({ ready: false, current: settlement, latest: null }, () => confirmed)
    expect(await screen.findByText('業主確認報價後才能產生結算單。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '產生結算單連結' })).not.toBeInTheDocument()
  })
})
