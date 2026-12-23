import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CashFlow } from '../api/types.ts'
import CashFlowPage from './CashFlowPage.tsx'

const flow: CashFlow = {
  today: '2026-12-09',
  until: '2027-02-06',
  days: 60,
  confirmedIn: 400000,
  estimatedIn: 300000,
  confirmedOut: 50000,
  estimatedOut: 500000,
  unscheduledCount: 2,
  unscheduledAmount: 600000,
  undatedOut: [
    { caseId: 1, caseName: '林宅', trade: '木作', amount: 35000, reason: 'visits_over' },
    { caseId: 1, caseName: '林宅', trade: '清潔', amount: 8000, reason: 'not_scheduled' },
  ],
  missingCosts: [{ caseId: 2, caseName: '陳宅', trade: '油漆', materialsOnly: false }],
  weeks: [
    {
      start: '2026-12-07',
      end: '2026-12-13',
      confirmedIn: 400000,
      estimatedIn: 0,
      confirmedOut: 50000,
      estimatedOut: 0,
      items: [
        { on: '2026-12-09', originalOn: '2026-12-07', direction: 'in', kind: 'receivable', estimated: false, overdue: true, caseId: 1, caseName: '林宅', label: '開工', amount: 400000 },
        { on: '2026-12-09', originalOn: '2026-11-30', direction: 'out', kind: 'payable', estimated: false, overdue: false, caseId: 1, caseName: '林宅', label: '阿明・水電', amount: 50000 },
      ],
    },
    {
      start: '2026-12-14',
      end: '2026-12-20',
      confirmedIn: 0,
      estimatedIn: 0,
      confirmedOut: 0,
      estimatedOut: 500000,
      items: [{ on: '2026-12-16', originalOn: '2026-12-16', direction: 'out', kind: 'crew', estimated: true, overdue: false, caseId: 1, caseName: '林宅', label: '水電・阿明', amount: 500000 }],
    },
    {
      start: '2026-12-21',
      end: '2026-12-27',
      confirmedIn: 0,
      estimatedIn: 300000,
      confirmedOut: 0,
      estimatedOut: 0,
      items: [{ on: '2026-12-23', originalOn: '2026-12-16', direction: 'in', kind: 'milestone', estimated: true, overdue: false, caseId: 1, caseName: '林宅', label: '中期', amount: 300000 }],
    },
  ],
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/money/cash-flow']}>
      <CashFlowPage />
    </MemoryRouter>,
  )
}

describe('CashFlowPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows weekly balances, flags the short week and separates estimates', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(flow), { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    expect(await screen.findByText('12/14–12/20 這週會缺錢')).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0 as never])).toBe('/api/cash-flow?days=60')
    const shortWeek = screen.getByLabelText('12/14–12/20 這週')
    expect(shortWeek).toHaveClass('cash-week--short')
    expect(within(shortWeek).getByText(/週末結餘/)).toHaveTextContent('-NT$ 150,000')
    expect(within(shortWeek).getByText('估計')).toBeInTheDocument()
    const firstWeek = screen.getByLabelText('12/7–12/13 這週')
    expect(within(firstWeek).getByText('逾期')).toBeInTheDocument()
    expect(within(firstWeek).getByText('逾期（原應 12/7 收）')).toBeInTheDocument()
    expect(within(firstWeek).getByRole('link', { name: /阿明・水電/ })).toHaveAttribute('href', '/cases/1?tab=expenses')
    expect(screen.getByText(/另有 2 筆還沒請款的款項/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('還有支出沒算進來，見下面。')
    expect(screen.getByRole('link', { name: /林宅.*還沒排進場：清潔 NT\$\s8,000.*進場日過了，報價成本還有剩：木作 NT\$\s35,000/ })).toHaveAttribute('href', '/cases/1?tab=schedule')
    expect(screen.getByRole('heading', { name: '不知道成本的工種 1 個' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /陳宅.*沒填成本或工錢：油漆/ })).toHaveAttribute('href', '/cases/2?tab=expenses')

    fireEvent.click(screen.getByRole('button', { name: '只看確定' }))
    expect(screen.queryByText(/這週會缺錢/)).not.toBeInTheDocument()
    expect(within(screen.getByLabelText('12/14–12/20 這週')).getByText('這週沒有預計的收付。')).toBeInTheDocument()
  })

  it('starts from the balance the designer keeps on this phone', async () => {
    localStorage.setItem('cashFlowOpeningBalance', '200000')
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(flow), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage()

    expect(await screen.findByText(/每週結餘都在 0 以上/)).toBeInTheDocument()
    const balance = screen.getByLabelText('目前帳上現金（選填）')
    expect(balance).toHaveValue('200000')
    fireEvent.change(balance, { target: { value: '100000' } })
    expect(screen.getByText('12/14–12/20 這週會缺錢')).toBeInTheDocument()
    expect(localStorage.getItem('cashFlowOpeningBalance')).toBe('100000')
    fireEvent.change(balance, { target: { value: '10k' } })
    expect(screen.getByText('請填整數金額，例如 300,000 或 30 萬')).toBeInTheDocument()
    expect(screen.getByText('12/14–12/20 這週會缺錢')).toBeInTheDocument()
    expect(localStorage.getItem('cashFlowOpeningBalance')).toBe('100000')
    fireEvent.change(balance, { target: { value: '20萬' } })
    expect(screen.getByText(/＝ NT\$\s200,000/)).toBeInTheDocument()
    expect(screen.getByText(/每週結餘都在 0 以上/)).toBeInTheDocument()
  })
})
