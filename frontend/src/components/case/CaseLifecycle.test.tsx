import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
    changeWaitingDays: null,
  },
}

const archivedCase: Case = { ...baseCase, archivedAt: '2026-12-10T00:00:00Z' }

describe('CaseLifecycle', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('archives an active case', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify(archivedCase), { status: 200, headers: { 'Content-Type': 'application/json' } })),
    )
    vi.stubGlobal('fetch', fetchMock)
    const onChanged = vi.fn()
    render(<CaseLifecycle caseData={baseCase} onChanged={onChanged} onDeleted={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: '封存案件' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(archivedCase))
    expect(fetchMock).toHaveBeenCalledWith('/api/cases/7/archive', expect.objectContaining({ method: 'POST' }))
    expect(screen.queryByRole('button', { name: '永久刪除' })).not.toBeInTheDocument()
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
