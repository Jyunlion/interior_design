import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../api/types.ts'
import CaseListPage from './CaseListPage.tsx'

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const emptyStudio = { name: '', phone: '', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 30 }
const filledStudio = { ...emptyStudio, name: '木與光設計', phone: '0912345678', bankAccount: '123-456' }

function makeCase(id: number, summary: Partial<Case['summary']> = {}): Case {
  return {
    id, name: `案件${id}`, clientName: '王大明', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', warrantyStart: '',
    warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '', offWeekdays: [0], workOnHolidays: false, extraOffDates: [], workHours: '', warranty: null, notes: '',
    createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', archivedAt: null, acceptedAt: null, acceptedBy: '', acceptanceSigned: false,
    summary: {
      confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false,
      paidTotal: 0, overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null,
      ...summary,
    },
  }
}

type Setup = { cases?: Case[]; archived?: Case[]; quotes?: Record<number, unknown[]>; agreements?: Record<number, unknown[]>; studio?: unknown }

function stubApi({ cases = [], archived = [], quotes = {}, agreements = {}, studio = emptyStudio }: Setup) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input)
    const quoteMatch = url.match(/\/api\/cases\/(\d+)\/quotes$/)
    if (quoteMatch) {
      return Promise.resolve(jsonResponse(quotes[Number(quoteMatch[1])] ?? []))
    }
    const agreementMatch = url.match(/\/api\/cases\/(\d+)\/design-agreements$/)
    if (agreementMatch) {
      return Promise.resolve(jsonResponse(agreements[Number(agreementMatch[1])] ?? []))
    }
    if (url.endsWith('/api/cases?archived=true')) {
      return Promise.resolve(jsonResponse(archived))
    }
    if (url.endsWith('/api/cases')) {
      return Promise.resolve(jsonResponse(cases))
    }
    if (url.endsWith('/api/sample-case')) {
      return Promise.resolve(jsonResponse({ id: 9 }))
    }
    if (url.endsWith('/api/studio')) {
      return Promise.resolve(jsonResponse(studio))
    }
    if (url.includes('/api/day-reminders')) {
      return Promise.resolve(jsonResponse({ crews: [], appointments: [] }))
    }
    if (url.includes('/api/backup-status')) {
      return Promise.resolve(jsonResponse({ lastExportAt: null, lastAutoBackupAt: null, due: false, autoBackupHealth: 'ok', autoBackupDaysWithoutSuccess: null, lastAutoBackupFailure: null }))
    }
    return Promise.resolve(jsonResponse([]))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<CaseListPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function stepRows() {
  return within(screen.getByRole('list', { name: '第一天三步驟' })).getAllByRole('listitem')
}

describe('CaseListPage first day guide', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('greets a brand-new account with a primary button and three linked steps', async () => {
    stubApi({})
    renderHome()
    expect(await screen.findByRole('link', { name: '新客人來了，先記下來' })).toHaveAttribute('href', '/cases/new')
    const [studio, newCase, quote] = stepRows()
    expect(studio).toHaveTextContent('填工作室資料與匯款帳號')
    expect(studio).toHaveTextContent('還沒做')
    expect(within(studio).getByRole('link')).toHaveAttribute('href', '/studio?return=%2F&need=payment')
    expect(within(newCase).getByRole('link')).toHaveAttribute('href', '/cases/new')
    expect(quote).toHaveTextContent('新增案件後就能開始做報價')
    expect(within(quote).queryByRole('link')).toBeNull()
    expect(screen.getByRole('link', { name: /^傳需求調查給新客/ })).toHaveAttribute('href', '/intakes')
    expect(screen.queryByText('還沒有案件，先新增一個吧。')).toBeNull()
    expect(screen.queryByText('先填工作室資料，業主連結才會有抬頭與匯款帳號。')).toBeNull()
  })

  it('marks the studio step done once contact and bank account are saved', async () => {
    stubApi({ studio: filledStudio })
    renderHome()
    await screen.findByRole('link', { name: '新客人來了，先記下來' })
    expect(stepRows()[0]).toHaveTextContent('已完成')
  })

  it('points the quote step at the first case until any quote exists', async () => {
    stubApi({ cases: [makeCase(7)], studio: filledStudio })
    renderHome()
    await screen.findByRole('list', { name: '第一天三步驟' })
    expect(screen.queryByRole('link', { name: '新客人來了，先記下來' })).toBeNull()
    const [, newCase, quote] = stepRows()
    expect(newCase).toHaveTextContent('已完成')
    expect(within(quote).getByRole('link')).toHaveAttribute('href', '/cases/7?tab=quotes')
    expect(screen.getByRole('button', { name: '看範例案件' })).toBeInTheDocument()
  })

  it('stops offering the sample beside a first case once it is in the list', async () => {
    stubApi({ cases: [makeCase(7), { ...makeCase(9), sample: true }], studio: filledStudio })
    renderHome()
    await screen.findByRole('list', { name: '第一天三步驟' })
    expect(screen.queryByRole('button', { name: '看範例案件' })).toBeNull()
  })

  it('hides the guide once a draft quote exists', async () => {
    const fetchMock = stubApi({ cases: [makeCase(7)], quotes: { 7: [{ id: 1, status: 'draft' }] } })
    renderHome()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/cases/7/quotes'), expect.anything()))
    await waitFor(() => expect(screen.getByText('先填工作室資料，業主連結才會有抬頭與匯款帳號。')).toBeInTheDocument())
    expect(screen.queryByRole('list', { name: '第一天三步驟' })).toBeNull()
  })

  it('hides the guide once a design agreement exists', async () => {
    const fetchMock = stubApi({ cases: [makeCase(7)], agreements: { 7: [{ id: 1, status: 'draft' }] } })
    renderHome()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/cases/7/design-agreements'), expect.anything()))
    await waitFor(() => expect(screen.getByText('先填工作室資料，業主連結才會有抬頭與匯款帳號。')).toBeInTheDocument())
    expect(screen.queryByRole('list', { name: '第一天三步驟' })).toBeNull()
  })

  it('skips quote lookups when the case list already shows a sent or confirmed quote', async () => {
    const fetchMock = stubApi({ cases: [makeCase(7, { quoteWaitingDays: 2 })] })
    renderHome()
    await screen.findByText('案件7')
    expect(screen.queryByRole('list', { name: '第一天三步驟' })).toBeNull()
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/quotes'))).toBe(false)
  })

  it('keeps the plain empty message when only archived cases exist', async () => {
    stubApi({ archived: [makeCase(3)] })
    renderHome()
    expect(await screen.findByText('還沒有案件，先新增一個吧。')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '新客人來了，先記下來' })).toBeNull()
  })

  it('opens a sample case from the guide with one request, however often it is tapped', async () => {
    const fetchMock = stubApi({})
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<CaseListPage />} />
          <Route path="/cases/:caseId" element={<p>範例打開了</p>} />
        </Routes>
      </MemoryRouter>,
    )
    const button = await screen.findByRole('button', { name: '看範例案件' })
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: '正在準備範例，再等幾秒…' })).toBeDisabled()
    fireEvent.click(button)
    expect(await screen.findByText('範例打開了')).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/sample-case'))).toHaveLength(1)
  })

  it('still offers a new case when there are only archived cases and the sample', async () => {
    stubApi({ cases: [{ ...makeCase(9), sample: true }], archived: [makeCase(3)] })
    renderHome()
    expect(await screen.findByRole('button', { name: '看範例案件' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '新增案件' })).toBeInTheDocument()
  })

  it('still greets a new account that only has the sample case', async () => {
    stubApi({ cases: [{ ...makeCase(9, { confirmedQuoteTotal: 1_000_000 }), sample: true }] })
    renderHome()
    expect(await screen.findByRole('link', { name: '新客人來了，先記下來' })).toBeInTheDocument()
    expect(stepRows()[1]).toHaveTextContent('還沒做')
    expect(screen.getByRole('link', { name: /案件9/ })).not.toHaveTextContent('等業主')
    expect(screen.queryByText(/所有案件/)).toBeNull()
  })

  it('lists the sample last and leaves it out of the count', async () => {
    stubApi({ cases: [{ ...makeCase(9), sample: true }, makeCase(7, { quoteWaitingDays: 2 }), makeCase(8, { confirmedQuoteTotal: 5 })] })
    renderHome()
    expect(await screen.findByRole('heading', { name: '所有案件 2 案' })).toBeInTheDocument()
    const cards = within(screen.getByRole('region', { name: '案件清單' })).getAllByRole('listitem')
    expect(cards[2]).toHaveTextContent('案件9')
  })
})
