import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseProfit as Profit } from '../api/types.ts'
import { makeProfit, makeTrade } from '../test/caseProfit.ts'
import CaseProfit from './CaseProfit.tsx'
import { expensesApi } from '../api/expenses.ts'

const onSeen = vi.fn()

function show(profit: Profit, path = '/cases/7?tab=expenses') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CaseProfit caseId={7} profit={profit} spending={{ spent: 60000, unpaidCost: 0, unpaid: 0 }} onSeen={onSeen} />
    </MemoryRouter>,
  )
}

const summary = () => document.querySelector('.case-profit > summary') as HTMLElement
const fold = () => summary().closest('details') as HTMLDetailsElement
const openFold = () =>
  act(async () => {
    fold().open = true
  })

const overspent = makeProfit({
  revenue: 380000,
  changeRevenue: 80000,
  cost: 320000,
  profit: 60000,
  changeProfit: 20000,
  signing: { revenue: 300000, cost: 210000, profit: 90000, missingCost: 0 },
  designFeeTotal: 50000,
  level: 'below_target',
  trades: [
    makeTrade('木作', { quoted: 180000, estimatedCost: 150000, spent: 30000, cost: 150000 }),
    makeTrade('水電', { quoted: 200000, estimatedCost: 120000, spent: 90000, pendingClaims: 20000, agreedLeft: 60000, otherPayees: 5000, openOrders: 1, materialsMissing: true, cost: 170000, over: 50000 }),
  ],
})

describe('CaseProfit', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    onSeen.mockReset()
  })

  it('leads with the expected margin and the one thing that matters most', () => {
    show(overspent)
    expect(summary()).toHaveTextContent('預估毛利 NT$ 60,000（15.8%）')
    expect(summary()).toHaveTextContent('低於目標 20%')
    expect(summary()).toHaveTextContent('還缺 1 個工種的材料費')
    expect(summary()).not.toHaveTextContent('水電')
    expect(fold().open).toBe(false)
  })

  it('does not write 100% while part of the expected cost is still to come', () => {
    show(makeProfit({ revenue: 100000, cost: 60200, profit: 39800, trades: [makeTrade('水電', { estimatedCost: 60200, cost: 60200 })] }))
    expect(screen.getByText(/99%／/)).toBeInTheDocument()
    expect(screen.queryByText(/100%／/)).toBeNull()
  })

  it('names the trades over budget once every cost is known, then the change since signing', () => {
    const settled = { ...overspent, trades: overspent.trades.map((trade) => ({ ...trade, openOrders: 0, materialsMissing: false })) }
    const { unmount } = show(settled)
    expect(summary()).toHaveTextContent('水電超出預算 NT$ 50,000')
    expect(summary()).not.toHaveTextContent('簽約時')
    unmount()
    show({ ...settled, trades: settled.trades.map((trade) => ({ ...trade, over: 0 })) })
    expect(summary()).toHaveTextContent('簽約時報價毛利 NT$ 90,000（30%），現在少 NT$ 30,000')
  })

  it('breaks the margin down into income, trades and the change since signing', () => {
    show({ ...overspent, level: '' })
    const income = screen.getByRole('region', { name: '收入', hidden: true })
    expect(income).toHaveTextContent('報價合約NT$ 300,000已簽變更單NT$ 80,000合計NT$ 380,000')
    expect(income).toHaveTextContent('設計費 NT$ 50,000 另外算，不在這個毛利裡。')
    const trades = within(screen.getByRole('region', { name: '各工種成本', hidden: true })).getAllByRole('listitem', { hidden: true })
    expect(trades.map((row) => row.textContent?.replace(/\u2060/g, '').replace(/\s/g, ' '))).toEqual([
      '水電至少 NT$ 170,000已記支出 NT$ 90,000、師傅請款待核對 NT$ 20,000、談好還沒請款 NT$ 60,000；報價成本 NT$ 120,000超出預算 NT$ 50,000其中 NT$ 5,000 不是付給談好的師傅，另外加上去材料費還沒記齊：1 筆訂料沒記金額',
      '木作NT$ 150,000先用報價成本 NT$ 150,000；目前已記支出 NT$ 30,000',
    ])
    expect(screen.getByRole('region', { name: '和簽約時比', hidden: true })).toHaveTextContent('簽約時報價毛利NT$ 90,000變更單帶來的毛利NT$ 20,000成本比預估多-NT$ 50,000現在預估毛利NT$ 60,000')
  })

  it('never gives one precise number while a trade has no known cost', () => {
    const profit = makeProfit({
      revenue: 300000,
      cost: 100000,
      profit: 200000,
      unknownTrades: ['泥作', ''],
      atMost: true,
      signing: { revenue: 300000, cost: 100000, profit: 200000, missingCost: 2 },
      trades: [makeTrade('水電', { quoted: 150000, estimatedCost: 100000, cost: 100000 }), makeTrade('泥作', { quoted: 100000, missingCost: 1, unknown: true }), makeTrade('', { quoted: 50000, missingCost: 1, unknown: true })],
    })
    show(profit)
    expect(summary()).toHaveTextContent('預估毛利 最多 NT$ 200,000（66.7%）')
    expect(summary()).toHaveTextContent('還缺 2 個工種的成本')
    expect(summary()).not.toHaveTextContent('簽約時')
    expect(screen.getAllByText('還不知道成本')).toHaveLength(2)
    expect(screen.queryByRole('region', { name: '和簽約時比', hidden: true })).toBeNull()
  })

  it('counts the trades without materials in one line and names them in the breakdown', () => {
    show(
      makeProfit({
        revenue: 580000,
        cost: 420000,
        profit: 160000,
        atMost: true,
        signing: { revenue: 580000, cost: 420000, profit: 160000, missingCost: 0 },
        trades: [
          makeTrade('水電', { quoted: 200000, estimatedCost: 158000, agreedLeft: 158000, cost: 158000, openOrders: 2, materialsExcluded: true, materialsMissing: true }),
          makeTrade('泥作', { quoted: 180000, estimatedCost: 120000, cost: 120000, openOrders: 1 }),
          makeTrade('油漆', { quoted: 100000, estimatedCost: 80000, agreedLeft: 70000, cost: 70000, below: 10000, materialsExcluded: true, materialsMissing: true }),
        ],
      }),
    )
    expect(summary()).toHaveTextContent('預估毛利 最多 NT$ 160,000（27.6%）')
    expect(summary()).toHaveTextContent('還缺 3 個工種的材料費')
    expect(summary()).not.toHaveTextContent('水電')
    const trades = screen.getByRole('region', { name: '各工種成本', hidden: true })
    expect(trades).toHaveTextContent('材料費還沒記齊：不含料，2 筆訂料沒記金額')
    expect(trades).toHaveTextContent('材料費還沒記齊：1 筆訂料沒記金額，先照報價成本算')
    expect(summary()).not.toHaveTextContent('簽約時')
    expect(screen.queryByText(/材料如果另外買/)).toBeNull()
  })

  it('gives no number at all when no cost is known', () => {
    show(makeProfit({ revenue: 100000, profit: 100000, unknownTrades: ['水電'], atMost: true, trades: [makeTrade('水電', { quoted: 100000, missingCost: 1, unknown: true })] }))
    expect(summary()).toHaveTextContent('預估毛利 還算不出來')
    expect(summary()).not.toHaveTextContent('100,000')
  })

  it('marks a warning as seen once she opens the breakdown', async () => {
    const seen = { ...overspent, seenLevel: 'below_target' as const }
    const post = vi.spyOn(expensesApi, 'seeCaseProfit').mockResolvedValue(seen)
    show(overspent)
    expect(post).not.toHaveBeenCalled()
    await openFold()
    await waitFor(() => expect(onSeen).toHaveBeenCalledWith(seen))
    expect(post).toHaveBeenCalledExactlyOnceWith(7)
  })

  it('opens from the reminder and records nothing when there is no change to see', async () => {
    const post = vi.spyOn(expensesApi, 'seeCaseProfit').mockResolvedValue(null)
    show({ ...overspent, seenLevel: 'below_target' }, '/cases/7?tab=expenses#profit')
    await waitFor(() => expect(fold().open).toBe(true))
    expect(post).not.toHaveBeenCalled()
  })
})
