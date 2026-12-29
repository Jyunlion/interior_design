import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Settlement, SettlementOverview, SettlementRecord } from '../api/types.ts'
import SettlementPage from './SettlementPage.tsx'
import { completeStudio } from '../test/studio.ts'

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

const billable = [
  { id: 11, name: '木作進場', amount: 300000, status: 'pending', trigger: { kind: 'trade_start', trade: '木作', metOn: '2026-12-02', ready: true, settled: true } },
  { id: 12, name: '尾款', amount: 200000, status: 'pending', trigger: { kind: 'settled', metOn: '2026-12-02', ready: true, settled: true } },
]

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function renderPage(overview: SettlementOverview, onIssue: () => SettlementRecord, milestones: unknown[] = billable) {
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
      if (url.endsWith('/link-states')) {
        return Promise.resolve(jsonResponse([]))
      }
      if (url.endsWith('/payments')) {
        return Promise.resolve(jsonResponse({ milestones, designFees: [], advances: [] }))
      }
      if (url.endsWith('/request')) {
        const found = billable.find(({ id }) => url.includes(`/payments/${id}/`))
        return Promise.resolve(jsonResponse({ ...found, status: 'requested', shareToken: 'pay' }))
      }
      if (url.endsWith('/studio')) {
        return Promise.resolve(jsonResponse(completeStudio))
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

  it('requests everything the signed settlement still owes with one button', async () => {
    renderPage({ ready: true, current: settlement, latest: { ...confirmed, changed: false } }, () => confirmed)
    fireEvent.click(await screen.findByRole('button', { name: /^一起請款（2 期）NT\$\s500,000$/ }))
    fireEvent.click(await screen.findByRole('button', { name: '確定請款 2 期' }))
    expect(await screen.findByText(/^已請款 2 期，共 NT\$\s500,000/)).toBeInTheDocument()
    expect(document.querySelectorAll('a.button--line')).toHaveLength(1)
  })

  it('leads to setting the installments when the settlement was signed before there were any', async () => {
    renderPage({ ready: true, current: settlement, latest: { ...confirmed, changed: false } }, () => confirmed, [])
    const next = await screen.findByRole('link', { name: '設定付款期數 ›' })
    expect(next).toHaveAttribute('href', '/cases/3?tab=payments#milestone-split')
    expect(next.closest('footer')).toHaveTextContent('還沒設付款期數，設好才能請款 NT$ 500,000')
  })

  it('shows the amount to pay and what the signature locks next to the button', async () => {
    renderPage({ ready: true, current: settlement, latest: null }, () => confirmed)
    const bar = (await screen.findByRole('button', { name: '產生結算單連結' })).closest('footer') as HTMLElement
    expect(bar).toHaveTextContent('本次應付尾款NT$ 500,000')
    expect(bar).toHaveTextContent('業主確認後就鎖定，再有變動要產生新版。')
  })

  it('explains that a confirmed quote comes first', async () => {
    renderPage({ ready: false, current: settlement, latest: null }, () => confirmed)
    expect(await screen.findByText('業主確認報價後才能產生結算單。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '產生結算單連結' })).not.toBeInTheDocument()
  })

  it('reminds the client on LINE when the settlement waited 3 days unsigned', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const waiting: SettlementRecord = { ...confirmed, confirmedAt: null, confirmedBy: '', changed: false, shareToken: 'set', issuedAt: '2026-12-11T02:00:00Z', lastRemindedAt: '2026-12-13T02:00:00Z', remindCount: 1 }
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posts.push(url)
          return Promise.resolve(jsonResponse({ ...waiting, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 2 }))
        }
        if (url.endsWith('/settlement')) {
          return Promise.resolve(jsonResponse({ ready: true, current: settlement, latest: waiting }))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(caseData))
      }),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/cases/3/settlement']}>
          <Routes>
            <Route path="/cases/:caseId/settlement" element={<SettlementPage />} />
          </Routes>
        </MemoryRouter>,
      )
      const reminder = await screen.findByRole('region', { name: '結算單簽名提醒' })
      expect(reminder).toHaveTextContent('結算單傳出 4 天，業主還沒簽名確認')
      const link = within(reminder).getByRole('link', { name: 'LINE 提醒業主' })
      const text = decodeURIComponent(link.getAttribute('href') ?? '')
      expect(text).toContain('王先生您好，之前傳給您「信義區住宅」的完工結算單（本次尾款 NT$ 500,000）')
      expect(text).toContain('/s/set')
      expect(within(reminder).getByText('上次提醒 12/13・共 1 次')).toBeTruthy()
      fireEvent.click(link)
      expect(await within(reminder).findByText('上次提醒 12/15・共 2 次')).toBeTruthy()
      expect(posts).toEqual(['/api/settlements/7/reminded'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('says the client paid and never offers another version for it', async () => {
    const paid = { payments: [], total: 500000, due: 0 }
    renderPage({ ready: true, current: { ...settlement, payments: [], paidTotal: 500000, balance: 0, dueNow: 0 }, latest: { ...confirmed, changed: false, paid } }, () => confirmed)
    expect(await screen.findByText('業主已付清')).toHaveTextContent('業主已付清NT$ 500,000')
    expect(screen.queryByRole('button', { name: /產生/ })).not.toBeInTheDocument()
    const text = decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
    expect(text).toContain('「信義區住宅」已收到 NT$ 500,000，尾款已付清，謝謝您')
    expect(text).not.toContain('簽名確認')
  })
})
