import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CaseDetailPage from './CaseDetailPage.tsx'

const caseData = {
  id: 1,
  name: '王宅',
  clientName: '王先生',
  clientPhone: '',
  address: '',
  areaPing: 0,
  needsPermit: false,
  permitStage: '',
  notes: '',
  warrantyStart: '',
  warrantyMonths: 12,
  startOn: '',
  finishOn: '',
  siteRules: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  archivedAt: null,
  acceptedAt: null,
  acceptedBy: '',
  acceptanceSigned: false,
  warranty: null,
  summary: {
    confirmedQuoteTotal: 0,
    approvedChangeTotal: 0,
    pendingChangeTotal: 0,
    contractTotal: 0,
    changeOrderPercent: 0,
    changeOrderWarning: false,
    paidTotal: 0,
    overduePaymentsCount: 0,
    signedDocumentsCount: 0,
    openPunchItems: 0,
    pendingSelections: 0,
    quoteWaitingDays: null,
    changeWaitingDays: null,
  },
}

describe('CaseDetailPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('brings the tab bar back into view when a tab is picked, so the new content is not off screen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? caseData : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const scrolled: Element[] = []
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this)
    }
    const { container } = render(
      <MemoryRouter initialEntries={['/cases/1']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    const paymentsTab = await screen.findByRole('tab', { name: '帳務' })
    expect(scrolled).toHaveLength(0)

    fireEvent.click(paymentsTab)

    expect(paymentsTab).toHaveAttribute('aria-selected', 'true')
    expect(scrolled).toEqual([container.querySelector('.tabs-anchor')])
  })

  it.each([
    [0, '追加減 NT$ 12,000'],
    [3000, '追加減（含待簽） NT$ 15,000'],
  ])('only mentions pending change orders when some are waiting (pending %i)', async (pending, text) => {
    const withChanges = {
      ...caseData,
      summary: { ...caseData.summary, confirmedQuoteTotal: 100000, contractTotal: 112000, approvedChangeTotal: 12000, pendingChangeTotal: pending, changeOrderPercent: 12 },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? withChanges : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const line = await screen.findByText(/^追加減/)
    expect(line.textContent?.startsWith(text)).toBe(true)
  })

  it('marks the site tab when crews are waiting on requested materials', async () => {
    const withRequests = { ...caseData, summary: { ...caseData.summary, openCrewRequests: 2 } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? withRequests : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    const siteTab = await screen.findByRole('tab', { name: /工地/ })
    expect(siteTab).toContainElement(screen.getByLabelText('師傅要的東西 2 項待處理'))
  })

  it('points the designer to 帳務 when the client reported a transfer that is not overdue', async () => {
    HTMLElement.prototype.scrollIntoView = () => {}
    const reported = { ...caseData, summary: { ...caseData.summary, pendingTransferReports: 2 } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? reported : String(input).includes('/payments') ? { milestones: [], designFees: [], advances: [] } : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('業主已回報匯款，待確認（2 筆）')).toBeInTheDocument()
    const paymentsTab = screen.getByRole('tab', { name: /帳務/ })
    expect(paymentsTab).toContainElement(screen.getByLabelText('業主已回報匯款，待確認'))
    fireEvent.click(screen.getByRole('button', { name: '到帳務確認收款' }))
    expect(paymentsTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('業主已回報匯款，待確認（2 筆）')).not.toBeInTheDocument()
  })
})
