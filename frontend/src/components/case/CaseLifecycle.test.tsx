import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import CaseLifecycle from './CaseLifecycle.tsx'

const baseCase: Case = {
  id: 7,
  name: '王先生 信義區住宅',
  clientName: '王先生',
  clientPhone: '',
  address: '',
  areaPing: 30,
  needsPermit: false,
  permitStage: '',
  warrantyStart: '',
  warrantyMonths: 12,
  startOn: '',
  finishOn: '',
  siteRules: '',
  offWeekdays: [0],
  workOnHolidays: false,
  extraOffDates: [],
  workHours: '',
  warranty: null,
  notes: '',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  archivedAt: null,
  acceptedAt: null,
  acceptedBy: '',
  acceptanceSigned: false,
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
  },
}

const archivedCase: Case = { ...baseCase, archivedAt: '2026-12-10T00:00:00Z' }

describe('CaseLifecycle', () => {
  afterEach(() => vi.unstubAllGlobals())

  function serve(payments: object) {
    const empty = { milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }
    const answer = (body: object) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const fetchMock = vi.fn((url: string) => answer(url.endsWith('/payments') ? { ...empty, ...payments } : archivedCase))
    vi.stubGlobal('fetch', fetchMock)
    return () => fetchMock.mock.calls.filter(([url]) => url === '/api/cases/7/archive').length
  }

  it('archives an active case that owes nothing at once', async () => {
    const archives = serve({ milestones: [{ id: 1, amount: 100, paidAmount: 90, waivedAmount: 10, status: 'paid' }] })
    const onChanged = vi.fn()
    render(<CaseLifecycle caseData={{ ...baseCase, summary: { ...baseCase.summary, contractTotal: 100 } }} onChanged={onChanged} onDeleted={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: '封存案件' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(archivedCase))
    expect(archives()).toBe(1)
    expect(screen.queryByRole('button', { name: '永久刪除' })).not.toBeInTheDocument()
  })

  it('warns how much is still unpaid and where to go before archiving, and still lets her', async () => {
    const archives = serve({ milestones: [{ id: 1, amount: 300000, paidAmount: 100000, status: 'partial' }, { id: 2, amount: 100000, paidAmount: 0, status: 'pending' }], unbilledAdvances: [{ amount: 5000 }] })
    const onChanged = vi.fn()
    render(<CaseLifecycle caseData={{ ...baseCase, summary: { ...baseCase.summary, contractTotal: 450000 } }} onChanged={onChanged} onDeleted={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByRole('button', { name: '封存案件' }))

    const warning = await screen.findByRole('group', { name: '還沒收的錢' })
    expect(warning).toHaveTextContent('這案還有 NT$ 355,000 沒收')
    expect(warning).toHaveTextContent('已請款 NT$ 200,000：')
    expect(warning).toHaveTextContent('還沒請款 NT$ 155,000：')
    expect(screen.getByRole('link', { name: '先去帳務收款' })).toHaveAttribute('href', '/cases/7?tab=payments')
    expect(archives()).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: '仍要封存' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(archivedCase))
  })

  it('counts what a refund reopened as money still to ask for', async () => {
    serve({ milestones: [{ id: 1, amount: 100000, paidAmount: 100000, status: 'paid' }] })
    render(<CaseLifecycle caseData={{ ...baseCase, summary: { ...baseCase.summary, contractTotal: 100000, refundedTotal: 10000 } }} onChanged={vi.fn()} onDeleted={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByRole('button', { name: '封存案件' }))

    expect(await screen.findByRole('group', { name: '還沒收的錢' })).toHaveTextContent('還沒請款 NT$ 10,000：')
  })

  it('shows why an archived lead was not going ahead', () => {
    render(<CaseLifecycle caseData={{ ...archivedCase, archiveReason: '預算不夠' }} onChanged={vi.fn()} onDeleted={vi.fn()} />)

    expect(screen.getByText('暫不進行的原因：預算不夠')).toBeInTheDocument()
  })

  it('requires typing the confirm word before deleting and warns about signed documents', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    vi.stubGlobal('fetch', fetchMock)
    const onDeleted = vi.fn()
    const signed: Case = { ...archivedCase, summary: { ...archivedCase.summary, signedDocumentsCount: 2 } }
    render(<CaseLifecycle caseData={signed} onChanged={vi.fn()} onDeleted={onDeleted} />)

    fireEvent.click(screen.getByRole('button', { name: '永久刪除' }))
    expect(screen.getByText(/此案件有 2 份業主已確認或簽認/)).toBeInTheDocument()
    const confirm = screen.getByRole('button', { name: '確定永久刪除' })
    expect(confirm).toBeDisabled()

    fireEvent.change(screen.getByLabelText('請輸入「刪除」確認'), { target: { value: '刪' } })
    expect(confirm).toBeDisabled()
    fireEvent.change(screen.getByLabelText('請輸入「刪除」確認'), { target: { value: '刪除' } })
    fireEvent.click(confirm)

    await waitFor(() => expect(onDeleted).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledWith('/api/cases/7', expect.objectContaining({ method: 'DELETE' }))
  })

  it('hides the signed documents warning when there are none', () => {
    render(<CaseLifecycle caseData={archivedCase} onChanged={vi.fn()} onDeleted={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '永久刪除' }))
    expect(screen.queryByText(/業主已確認或簽認/)).not.toBeInTheDocument()
  })
})
