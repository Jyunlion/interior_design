import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, QuoteSource } from '../../api/types.ts'
import { sampleContract } from '../../test/contract.ts'
import QuotesTab from './QuotesTab.tsx'

const caseData = { id: 7, name: '陳先生 新案' } as Case

const source: QuoteSource = {
  quoteId: 3,
  caseId: 2,
  caseName: '林小姐 30 坪',
  areaPing: 30,
  version: 2,
  status: 'confirmed',
  total: 150000,
  itemCount: 12,
  createdAt: '2026-11-01T00:00:00Z',
  approvedChangeOrders: 0,
  finalTotal: 0,
  finalItemCount: 0,
}

function CopiedState() {
  return <p>報價編輯頁 {String(useLocation().state ?? '')}</p>
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('QuotesTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows when the client first opened a sent quote', async () => {
    const quotes = [{ id: 4, caseId: 7, version: 1, status: 'sent', total: 50000, confirmedBy: '', confirmedAt: null }]
    const opens = [{ kind: 'quote', targetId: 4, firstOpenedAt: '2026-12-10T06:05:00Z', lastOpenedAt: '2026-12-10T06:05:00Z', openCount: 1 }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/link-opens') ? opens : quotes))),
    )
    render(
      <MemoryRouter>
        <QuotesTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('業主 12/10 14:05 已讀')).toBeInTheDocument()
  })

  function stubCase(quoteStatuses: string[], payments: object, schedule: object[] = [], contracts: object[] = []) {
    const quotes = quoteStatuses.map((status, i) => ({ id: 40 - i, caseId: 7, version: quoteStatuses.length - i, status, total: 1586110, confirmedBy: '', confirmedAt: null }))
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      return Promise.resolve(jsonResponse(url.endsWith('/payments') ? { milestones: [], designFees: [], ...payments } : url.endsWith('/schedule') ? schedule : url.endsWith('/construction-contracts') ? contracts : url.endsWith('/quotes') ? quotes : []))
    }))
  }

  const signing = { id: 1, name: '簽約', label: '工程款（簽約）', amount: 475833, status: 'pending', trigger: { kind: 'quote_confirmed', ready: true } }
  const designFee = { id: 9, name: '設計費', amount: 50000, status: 'pending', trigger: { kind: 'agreement_signed', ready: true } }
  const requested = { ...signing, status: 'requested', trigger: undefined }

  it.each([
    ['the signing payment', { milestones: [signing] }, [], /^去請款 NT\$\s475,833：工程款（簽約）$/, '/cases/7?tab=payments#billing-due'],
    ['the design fee together with the signing payment', { milestones: [signing], designFees: [designFee] }, [], /^去請款 2 期 NT\$\s525,833：/, '/cases/7?tab=payments#billing-due'],
    ['the payment plan when none is set', {}, [], /^設定付款分期，才能請款$/, '/cases/7?tab=payments'],
    ['the crew schedule once the signing payment is requested', { milestones: [requested] }, [], /^排工班$/, '/cases/7?tab=schedule&add=crew'],
  ])('puts %s first after the client signs, not a new version', async (_name, payments, schedule, label, to) => {
    stubCase(['confirmed'], payments, schedule)
    render(<MemoryRouter><QuotesTab caseData={caseData} /></MemoryRouter>)
    const step = await screen.findByRole('link', { name: label })
    expect(step).toHaveAttribute('href', to)
    expect(step).toHaveClass('button--primary')
    expect(document.querySelectorAll('.button--primary')).toHaveLength(1)
    expect(screen.getByRole('button', { name: '建立新版本報價（複製已確認版）' })).toHaveClass('button--secondary')
  })

  it('leaves only the quiet new version button once billed and scheduled', async () => {
    stubCase(['confirmed'], { milestones: [requested] }, [{ id: 3 }])
    render(<MemoryRouter><QuotesTab caseData={caseData} /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: '建立新版本報價（複製已確認版）' })).toHaveClass('button--secondary')
    expect(document.querySelector('.button--primary')).toBeNull()
  })

  it('offers the construction contract beside the next step once the quote is signed', async () => {
    stubCase(['confirmed'], {})
    render(<MemoryRouter><QuotesTab caseData={caseData} /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: '做工程合約書' })).toHaveClass('button--secondary')
    expect(screen.queryByRole('button', { name: /^工程合約書/ })).toBeNull()
  })

  it('keeps the contract next to the quote when nothing else is left, and says nothing after acceptance', async () => {
    stubCase(['confirmed'], { milestones: [requested] }, [{ id: 3 }])
    const { unmount } = render(<MemoryRouter><QuotesTab caseData={caseData} /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: /^工程合約書/ })).toBeInTheDocument()
    unmount()
    render(<MemoryRouter><QuotesTab caseData={{ ...caseData, acceptedAt: '2026-12-01T00:00:00Z' }} /></MemoryRouter>)
    await screen.findByRole('button', { name: '建立新版本報價（複製已確認版）' })
    expect(screen.queryByRole('button', { name: /工程合約書/ })).toBeNull()
  })

  it('links to the latest contract and keeps the signed version in sight', async () => {
    const signed = { ...sampleContract, status: 'confirmed', confirmedBy: '林小姐', confirmedAt: '2026-12-10T06:05:00Z' }
    stubCase(['confirmed'], {}, [], [{ ...signed, id: 6, version: 2, status: 'draft', confirmedAt: null, confirmedBy: '' }, signed])
    render(<MemoryRouter><QuotesTab caseData={caseData} /></MemoryRouter>)
    const row = await screen.findByRole('link', { name: /^工程合約書/ })
    expect(row).toHaveAttribute('href', '/construction-contracts/6')
    expect(row).toHaveTextContent('第 1 版業主已簽名')
    expect(screen.queryByRole('button', { name: '做工程合約書' })).toBeNull()
  })

  it('puts a due design fee before the quote still being written', async () => {
    stubCase(['draft'], { designFees: [designFee] })
    render(<MemoryRouter><QuotesTab caseData={{ ...caseData, summary: { billingReady: 1 } } as Case} /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: /^去請款 NT\$\s50,000：設計費$/ })).toHaveClass('button--primary')
    expect(screen.getByRole('link', { name: '繼續編輯第 1 版報價' })).toHaveClass('button--secondary')
  })

  it('creates the first quote by copying a past case', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/quote-sources')) {
        return Promise.resolve(jsonResponse([source]))
      }
      if (init?.method === 'POST') {
        expect(JSON.parse(String(init.body))).toEqual({ copyFromQuoteId: 3, includeApprovedChanges: false })
        return Promise.resolve(jsonResponse({ id: 9 }, 201))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter initialEntries={['/cases/7']}>
        <Routes>
          <Route path="/cases/7" element={<QuotesTab caseData={caseData} />} />
          <Route path="/quotes/9" element={<CopiedState />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '從過去案件複製報價' }))
    fireEvent.click(await screen.findByRole('button', { name: /林小姐 30 坪/ }))
    await waitFor(() => expect(screen.getByText('報價編輯頁')).toBeInTheDocument())
  })

  it('copies the final scope with approved change orders by default', async () => {
    const withChanges = { ...source, approvedChangeOrders: 2, finalTotal: 162000, finalItemCount: 13 }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/quote-sources')) {
          return Promise.resolve(jsonResponse([withChanges]))
        }
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ id: 9 }, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/7']}>
        <Routes>
          <Route path="/cases/7" element={<QuotesTab caseData={caseData} />} />
          <Route path="/quotes/9" element={<p>報價編輯頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '從過去案件複製報價' }))
    fireEvent.click(await screen.findByRole('button', { name: /林小姐 30 坪/ }))
    expect(screen.getByRole('radio', { name: /^含已同意變更單的最終項目/ })).toBeChecked()
    expect(screen.getByText(/已確認報價加上 2 張已同意變更單・13 項/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '換一個案件' }))
    fireEvent.click(screen.getByRole('button', { name: /林小姐 30 坪/ }))
    fireEvent.click(screen.getByRole('radio', { name: /^原始報價/ }))
    fireEvent.click(screen.getByRole('button', { name: '複製成新草稿' }))
    await waitFor(() => expect(screen.getByText('報價編輯頁')).toBeInTheDocument())
    expect(bodies).toEqual([{ copyFromQuoteId: 3, includeApprovedChanges: false }])
  })

  it('sends the final scope option when left as default', async () => {
    const withChanges = { ...source, approvedChangeOrders: 1, finalTotal: 162000, finalItemCount: 13 }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/quote-sources')) {
          return Promise.resolve(jsonResponse([withChanges]))
        }
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ id: 9 }, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <QuotesTab caseData={caseData} />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '從過去案件複製報價' }))
    fireEvent.click(await screen.findByRole('button', { name: /林小姐 30 坪/ }))
    fireEvent.click(screen.getByRole('button', { name: '複製成新草稿' }))
    await waitFor(() => expect(bodies).toEqual([{ copyFromQuoteId: 3, includeApprovedChanges: true }]))
  })

  it.each([
    ['the draft being edited', { status: 'draft', sentAt: null }, '改版中', '繼續編輯第 2 版報價'],
    ['the version that was sent', { status: 'sent', sentAt: '2026-12-12T03:00:00Z' }, '已換新版', '看第 2 版報價'],
  ])('opens %s, not the version it replaces', async (_name, newest, badge, action) => {
    const base = { caseId: 7, total: 50000, confirmedBy: '', confirmedAt: null }
    const quotes = [{ ...base, id: 5, version: 2, ...newest }, { ...base, id: 4, version: 1, status: 'superseded', sentAt: '2026-12-10T03:00:00Z' }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/quotes') ? quotes : []))))
    render(<MemoryRouter><QuotesTab caseData={caseData} /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: action })).toHaveAttribute('href', '/quotes/5?case=7')
    expect(screen.getByText(badge)).toBeInTheDocument()
  })

  const sentQuote = { id: 5, caseId: 7, version: 2, status: 'sent', total: 50000, confirmedBy: '', confirmedAt: null, sentAt: '2020-01-01T03:00:00Z', validUntil: '2020-01-31', expired: true, shareToken: 'tok' }

  function stubSent(quote: object, older: object[] = []) {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      return Promise.resolve(jsonResponse(url.endsWith('/valid-until') ? { ...quote, expired: false, validUntil: '2999-01-31' } : url.endsWith('/reminded') ? { ...quote, expired: false, lastRemindedAt: new Date().toISOString(), remindCount: 1 } : url.endsWith('/quotes') ? [quote, ...older] : []))
    }))
    return calls
  }

  it('extends an expired quote first, then offers the reminder until it was just sent', async () => {
    const calls = stubSent(sentQuote)
    render(<MemoryRouter><QuotesTab caseData={{ ...caseData, clientName: '林小姐' }} /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: '延長 30 天' }))
    const reminder = await screen.findByRole('link', { name: 'LINE 提醒業主' })
    expect(decodeURIComponent(reminder.getAttribute('href') ?? '')).toContain('/s/tok')
    fireEvent.click(reminder)
    expect(await screen.findByText(/^上次提醒 .*共 1 次$/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LINE 提醒業主' })).toBeNull()
    expect(calls.filter((call) => !call.startsWith('GET'))).toHaveLength(2)
  })

  it.each([
    ['its design credit is out of date', { summary: { outdatedCreditQuotes: [5] } }],
    ['the case is archived', { archivedAt: '2026-12-01T00:00:00Z' }],
  ])('does not chase the client when %s', async (_name, changes) => {
    stubSent(sentQuote)
    render(<MemoryRouter><QuotesTab caseData={{ ...caseData, ...changes } as Case} /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: '看第 2 版報價' })).toHaveClass('button--primary')
    expect(screen.queryByRole('button', { name: '延長 30 天' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'LINE 提醒業主' })).toBeNull()
  })

  it('folds older versions and says which one is signed', async () => {
    stubSent(sentQuote, [{ ...sentQuote, id: 4, version: 1, status: 'confirmed', expired: false, total: 48000, confirmedBy: '林小姐', confirmedAt: '2020-01-01T03:00:00Z' }])
    render(<MemoryRouter><QuotesTab caseData={caseData} /></MemoryRouter>)
    expect(await screen.findByText(/^第 1 版已簽/)).toHaveTextContent('NT$ 48,000')
    expect(screen.getByRole('heading', { name: '之前 1 版' }).closest('details')).not.toHaveAttribute('open')
  })
})
