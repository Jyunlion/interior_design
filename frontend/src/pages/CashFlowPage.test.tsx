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
        { on: '2026-12-09', originalOn: '2026-12-07', direction: 'in', kind: 'receivable', estimated: false, overdue: true, caseId: 1, caseName: '林宅', label: '開工', amount: 400000, milestoneId: 7 },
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

  const answer = () => screen.getByRole('status')
  const serveFlow = () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(flow), { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('says when money runs short, by how much, and what can be collected', async () => {
    localStorage.setItem('cashFlowOpeningBalance', '100000')
    const fetchMock = serveFlow()
    renderPage()

    const picture = await screen.findByRole('img', { name: /未來 60 天的帳上餘額/ })
    expect(String(fetchMock.mock.calls[0][0 as never])).toBe('/api/cash-flow?days=60')
    expect(picture).toHaveAccessibleName(/今天 12\/9 NT\$\s450,000；12\/16 起不夠；最低 12\/16 -NT\$\s50,000；2\/6 NT\$\s250,000；12\/16 起含估計/)
    expect(answer()).toHaveTextContent('12/16 起錢不夠，最多差 NT$ 50,000')
    expect(within(answer()).getByRole('link', { name: '還有支出沒算進來' })).toHaveAttribute('href', '#cash-gaps')

    const rescue = screen.getByRole('region', { name: '現在可以收的錢' })
    expect(rescue).toHaveTextContent(/圖上已經算進這些錢，全部收到，最多還是差 NT\$\s50,000。/)
    expect(within(rescue).getByRole('link', { name: /林宅・開工.*逾期，原應 12\/7 收.*400,000/ })).toHaveAttribute('href', '/cases/1?tab=payments#payment-7')

    const shortWeek = screen.getByRole('listitem', { name: '12/14–12/20 這週' })
    expect(shortWeek).toHaveClass('cash-week--short')
    expect(shortWeek.querySelector('summary')).toHaveTextContent(/淨收付 -500,000週末結餘 -50,000/)
    expect(within(shortWeek).getByText('估計')).toBeInTheDocument()
    expect(screen.getByText('12/7–12/13').closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('group', { name: '60 天合計' })).toHaveTextContent('收 NT$ 700,000（估計 NT$ 300,000）付 NT$ 550,000（估計 NT$ 500,000）')
    expect(screen.getByText(/另有 2 筆還沒請款的款項/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /林宅.*還沒排進場：清潔 NT\$\s8,000.*進場日過了，報價成本還有剩：木作 NT\$\s35,000/ })).toHaveAttribute('href', '/cases/1?tab=schedule')
    expect(screen.getByRole('heading', { name: '不知道成本的工種 1 個' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /陳宅.*沒填成本或工錢：油漆/ })).toHaveAttribute('href', '/cases/2?tab=expenses')

    fireEvent.click(screen.getByRole('button', { name: '只看確定' }))
    expect(answer()).toHaveTextContent('到 2/6 都夠付，最低剩 NT$ 450,000')
    expect(screen.queryByRole('region', { name: '現在可以收的錢' })).not.toBeInTheDocument()
    expect(screen.queryByText(/起含估計/)).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '12/14–12/20 這週' }).querySelector('details')).toBeNull()
  })

  it('does not call it a shortage before the balance is filled in', async () => {
    serveFlow()
    renderPage()

    const picture = await screen.findByRole('img', { name: /還沒填帳上現金，從 0 起算/ })
    expect(picture).not.toHaveAccessibleName(/不夠/)
    expect(answer()).toHaveTextContent('帳上要有 NT$ 150,000 才夠付到 2/6')
    expect(answer()).toHaveTextContent('還沒填帳上現金，下圖從 0 起算。')
    expect(screen.queryByRole('region', { name: '現在可以收的錢' })).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '12/14–12/20 這週' })).not.toHaveClass('cash-week--short')

    fireEvent.change(screen.getByLabelText('目前帳上現金'), { target: { value: '0' } })
    expect(answer()).toHaveTextContent('12/16 起錢不夠，最多差 NT$ 150,000')
  })

  it('keeps the balance on this phone and ignores what it cannot read', async () => {
    localStorage.setItem('cashFlowOpeningBalance', '200000')
    serveFlow()
    renderPage()

    const balance = await screen.findByLabelText('目前帳上現金')
    expect(balance).toHaveValue('200000')
    expect(answer()).toHaveTextContent('最低剩 NT$ 50,000')
    fireEvent.change(balance, { target: { value: '100000' } })
    expect(localStorage.getItem('cashFlowOpeningBalance')).toBe('100000')
    fireEvent.change(balance, { target: { value: '10k' } })
    expect(screen.getByText('請填整數金額，例如 300,000 或 30 萬')).toBeInTheDocument()
    expect(answer()).toHaveTextContent('最多差 NT$ 50,000')
    expect(localStorage.getItem('cashFlowOpeningBalance')).toBe('100000')
    fireEvent.change(balance, { target: { value: '20萬' } })
    expect(screen.getByText(/＝ NT\$\s200,000/)).toBeInTheDocument()
    expect(screen.getByText(/最低剩/)).toHaveTextContent('NT$ 50,000')
  })
})
