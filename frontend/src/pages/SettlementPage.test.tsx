import { act, fireEvent, render, screen, within } from '@testing-library/react'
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

function renderPage(overview: SettlementOverview, onIssue: () => SettlementRecord, milestones: unknown[] = billable, paymentsHeld: Promise<void> = Promise.resolve()) {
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
        return paymentsHeld.then(() => jsonResponse({ milestones, designFees: [], advances: [] }))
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

  it('shows the statement only once everything above it has arrived', async () => {
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    renderPage({ ready: true, current: settlement, latest: { ...confirmed, confirmedAt: null, confirmedBy: '', changed: false } }, vi.fn(), billable, held)
    expect(await screen.findByText('信義區住宅')).toBeInTheDocument()
    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByText('傳給業主確認結算金額')).toBeNull()
    release()
    expect(await screen.findByText('傳給業主確認結算金額')).toBeInTheDocument()
    expect(screen.queryByText('載入中…')).toBeNull()
  })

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

  describe('while a transfer the client reported is not confirmed', () => {
    const report = { id: 9, amount: 300000, transferredOn: '2026-12-09', accountLast5: '12345', note: '', reportedBy: '王先生', reportedAt: '2026-12-09T02:00:00Z' }
    const billed = [{ ...billable[0], status: 'requested', requestedAt: '2026-12-01T00:00:00Z', paidAmount: 0, transferReports: [report] }, billable[1]]

    function show(latest: SettlementRecord | null, milestones: unknown[] = billed) {
      const calls: { url: string; body?: string }[] = []
      const respond = { milestones }
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input)
          if (init?.method === 'POST') {
            calls.push({ url, body: init.body as string })
            respond.milestones = url.includes('/record') ? [{ ...billed[0], status: 'paid', transferReports: [] }, billed[1]] : respond.milestones
            return Promise.resolve(jsonResponse(url.includes('/settlement') ? { ...confirmed, confirmedAt: null, changed: false, shareToken: 'new' } : {}))
          }
          const answer = url.endsWith('/settlement') ? { ready: true, current: settlement, latest } : url.endsWith('/payments') ? { milestones: respond.milestones, designFees: [], advances: [] } : url.endsWith('/link-states') ? [] : caseData
          return Promise.resolve(jsonResponse(answer))
        }),
      )
      render(
        <MemoryRouter initialEntries={['/cases/3/settlement']}>
          <Routes>
            <Route path="/cases/:caseId/settlement" element={<SettlementPage />} />
          </Routes>
        </MemoryRouter>,
      )
      return calls
    }

    it('asks to confirm it first, then offers the settlement', async () => {
      const calls = show(null)
      const waiting = await screen.findByRole('list', { name: '業主說已經匯款，還沒確認' })
      expect(waiting).toHaveTextContent('先看存摺或網銀，末五碼 12345 的 NT$ 300,000 真的入帳了再確認。')
      expect(screen.queryByRole('button', { name: '產生結算單連結' })).toBeNull()
      expect(screen.getByRole('status')).toHaveTextContent('業主說已匯 NT$ 300,000，還沒確認。現在產生會當作還沒付。')
      fireEvent.click(within(waiting).getByRole('button', { name: /^確認收款 NT\$\s300,000$/ }))
      expect(await screen.findByRole('button', { name: '產生結算單連結' })).toBeEnabled()
      expect(calls).toHaveLength(1)
      expect(calls[0].url).toBe('/api/transfer-reports/9/record')
      expect(JSON.parse(calls[0].body ?? '')).toEqual({ paidAmount: 300000, paidOn: '2026-12-09', receiptNo: '', method: 'transfer', accountLast5: '12345' })
    })

    it('issues without it only when told to, and says so in the message', async () => {
      const calls = show(null)
      fireEvent.click(await screen.findByRole('button', { name: '先不算進去，照樣產生' }))
      const line = await screen.findByRole('link', { name: '傳到 LINE' })
      expect(calls.map(({ url }) => url)).toEqual(['/api/cases/3/settlement?leaveOutReported=true'])
      expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('您回報的匯款 NT$ 300,000 確認入帳後會再扣掉')
    })

    it('confirms one transfer that pays several bills once', async () => {
      const part = (id: number, amount: number) => ({ ...report, id, amount, batchId: 9, batchTotal: 500000 })
      const calls = show(null, [{ ...billed[0], transferReports: [part(9, 300000)] }, { ...billable[1], status: 'requested', paidAmount: 0, transferReports: [part(10, 200000)] }])
      fireEvent.click(await screen.findByRole('button', { name: /^確認收款 NT\$\s500,000$/ }))
      await screen.findByRole('button', { name: '產生結算單連結' })
      expect(calls[0].url).toBe('/api/transfer-batches/9/record')
      expect(JSON.parse(calls[0].body ?? '')).toEqual({ amount: 500000, paidOn: '2026-12-09', accountLast5: '12345', parts: [{ reportId: 9, amount: 300000 }, { reportId: 10, amount: 200000 }] })
    })
  })

  it('adds an installment for what the others left out before billing', async () => {
    const calls: string[] = []
    let added = false
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          calls.push(url)
          added = true
          return Promise.resolve(jsonResponse({}))
        }
        const answer = url.endsWith('/settlement') ? { ready: true, current: settlement, latest: { ...confirmed, changed: false }, uncovered: added ? 0 : 200000 } : url.endsWith('/payments') ? { milestones: added ? billable : [billable[0]], designFees: [], advances: [] } : url.endsWith('/link-states') ? [] : url.endsWith('/studio') ? completeStudio : caseData
        return Promise.resolve(jsonResponse(answer))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/settlement']}>
        <Routes>
          <Route path="/cases/:caseId/settlement" element={<SettlementPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const add = await screen.findByRole('button', { name: /^補一期 NT\$\s200,000，再請款$/ })
    expect(add.closest('footer')).toHaveTextContent('各期加起來比結算少 NT$ 200,000')
    fireEvent.click(add)
    expect(await screen.findByRole('button', { name: /^一起請款（2 期）NT\$\s500,000$/ })).toBeInTheDocument()
    expect(calls).toEqual(['/api/cases/3/settlement/rest'])
  })

  it('opens on the sum and keeps the four sections folded', async () => {
    renderPage({ ready: true, current: { ...settlement, addedTotal: 20000, contractTotal: 520000, paidTotal: 120000, balance: 400000, dueNow: 400000 }, latest: null }, () => confirmed)
    const summary = await screen.findByRole('region', { name: '本次應付尾款' })
    expect(summary.textContent?.replaceAll('\u00a0', ' ')).toMatch(/^本次應付尾款NT\$ 400,000.*工程合約NT\$ 500,000＋追加NT\$ 20,000－已收NT\$ 120,000$/)
    const folds = [...document.querySelectorAll('.statement__fold')]
    expect(folds.map((fold) => fold.querySelector('h2')?.textContent)).toEqual(['一、工程合約', '二、追加減', '三、已收工程款', '四、尾款'])
    expect(folds.every((fold) => !fold.hasAttribute('open'))).toBe(true)
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    expect(folds.every((fold) => fold.hasAttribute('open'))).toBe(true)
    act(() => void window.dispatchEvent(new Event('afterprint')))
    expect(folds.some((fold) => fold.hasAttribute('open'))).toBe(false)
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
        if (url.endsWith('/payments')) {
          return Promise.resolve(jsonResponse({ milestones: [], designFees: [], advances: [] }))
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

  it('lists the question about the amount and stops asking for a signature until it is answered', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const waiting: SettlementRecord = { ...confirmed, confirmedAt: null, confirmedBy: '', changed: false, shareToken: 'set', issuedAt: '2026-12-05T02:00:00Z' }
    const question = { id: 9, caseId: 3, location: '', description: '拆除費不是講好五萬？', requester: '王先生', status: 'received', reply: '', changeOrderId: null, createdAt: '2026-12-14T02:00:00Z', resolvedAt: null, photoIds: [], sourceKind: 'settlement', sourceId: 7, sourceToken: 'set' }
    renderPage({ ready: true, current: settlement, latest: waiting }, () => waiting)
    const plain = vi.mocked(fetch).getMockImplementation()
    let answered = false
    vi.mocked(fetch).mockImplementation((input, init) => {
      const url = String(input)
      if (url.endsWith('/decline')) {
        answered = true
      }
      return url.includes('client-requests') ? Promise.resolve(jsonResponse(url.endsWith('/decline') ? question : [answered ? { ...question, status: 'declined', reply: '含清運' } : question])) : plain!(input, init)
    })
    try {
      expect(await screen.findByText('拆除費不是講好五萬？')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: '結算單簽名提醒' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '回覆業主' }))
      fireEvent.change(screen.getByLabelText('回覆業主（會顯示在結算單連結）'), { target: { value: '含清運' } })
      fireEvent.click(screen.getByRole('button', { name: '送出回覆' }))
      expect(await screen.findByRole('region', { name: '結算單簽名提醒' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says the client paid and never offers another version for it', async () => {
    const paid = { payments: [], total: 500000, due: 0 }
    renderPage({ ready: true, current: { ...settlement, payments: [], paidTotal: 500000, balance: 0, dueNow: 0 }, latest: { ...confirmed, changed: false, paid } }, () => confirmed)
    expect(await screen.findByText('業主已付清，一共付了')).toHaveTextContent('業主已付清，一共付了NT$ 500,000')
    expect(screen.queryByRole('button', { name: /產生/ })).not.toBeInTheDocument()
    const text = decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
    expect(text).toContain('「信義區住宅」已收到 NT$ 500,000，尾款已付清，謝謝您')
    expect(text).not.toContain('簽名確認')
  })
})
