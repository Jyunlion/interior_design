import { describe, expect, it } from 'vitest'
import type { ChangeOrder, Expense, LineItemView, Payable, Quote } from '../api/types.ts'
import { budgetByTrade, grossMargin, payableMessage, payablesByPayee, totalsByPayee } from './expenses.ts'

function expense(id: number, payee: string, amount: number): Expense {
  return { id, caseId: 1, spentOn: '2026-12-01', payee, trade: '', amount, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], createdAt: '' }
}

describe('totalsByPayee', () => {
  it('adds up what each payee received, biggest first', () => {
    const list = [expense(1, '阿明', 45000), expense(2, '冠軍建材', 60000), expense(3, '阿明', 30000)]
    expect(totalsByPayee(list)).toEqual([
      { payee: '阿明', total: 75000, count: 2 },
      { payee: '冠軍建材', total: 60000, count: 1 },
    ])
  })
})

describe('grossMargin', () => {
  it('rounds the margin to one decimal', () => {
    expect(grossMargin(300000, 200000)).toEqual({ amount: 100000, percent: 33.3 })
  })

  it('has no percentage before there is a contract', () => {
    expect(grossMargin(0, 5000)).toEqual({ amount: -5000, percent: null })
  })

  it('compares quoted amounts with spending per trade', () => {
    const item = (trade: string, amount: number) => ({ trade, amount }) as LineItemView
    const quotes = [
      { version: 1, status: 'confirmed', items: [item('水電', 999999)] },
      { version: 2, status: 'confirmed', items: [item('水電', 100000), item('泥作', 200000), item(' ', 5000)] },
    ] as Quote[]
    const changeOrders = [
      { status: 'approved', items: [item('水電', 20000), item('泥作', -50000)] },
      { status: 'sent', items: [item('木作', 80000)] },
    ] as ChangeOrder[]
    const expenses = [
      { ...expense(1, '阿明', 90000), trade: '水電' },
      { ...expense(2, '阿明', 40000), trade: '水電 ' },
      { ...expense(3, '油漆行', 30000), trade: '油漆' },
      { ...expense(4, '雜支', 1000), trade: '' },
    ]
    expect(budgetByTrade(quotes, changeOrders, expenses)).toEqual([
      { trade: '泥作', budget: 150000, spent: 0, remaining: 150000, estimatedCost: 0, missingCost: 1 },
      { trade: '水電', budget: 120000, spent: 130000, remaining: -10000, estimatedCost: 0, missingCost: 2 },
      { trade: '未分工種', budget: 5000, spent: 1000, remaining: 4000, estimatedCost: 0, missingCost: 1 },
      { trade: '油漆', budget: 0, spent: 30000, remaining: -30000, estimatedCost: 0, missingCost: 0 },
    ])
    expect(budgetByTrade([], changeOrders, expenses)).toEqual([])
  })

  it('adds up the estimated cost per trade from quote and approved change order costs', () => {
    const item = (trade: string, quantityMilli: number, unitPrice: number, unitCost: number) =>
      ({ trade, quantityMilli, unitPrice, unitCost, amount: Math.round((quantityMilli * unitPrice) / 1000) }) as LineItemView
    const quotes = [{ version: 1, status: 'confirmed', items: [item('泥作', 10000, 4500, 3500), item('泥作', 1000, 2000, 0)] }] as Quote[]
    const changeOrders = [{ status: 'approved', items: [item('泥作', -2000, 4500, 3500)] }] as ChangeOrder[]
    const expenses = [{ ...expense(1, '阿明', 30000), trade: '泥作' }]
    expect(budgetByTrade(quotes, changeOrders, expenses)).toEqual([
      { trade: '泥作', budget: 38000, spent: 30000, remaining: 8000, estimatedCost: 28000, missingCost: 1 },
    ])
  })

  it('groups unpaid expenses per payee with a statement to send', () => {
    const payable = (expenseId: number, payee: string, caseName: string, amount: number): Payable => ({
      expenseId,
      caseId: 1,
      caseName,
      payee,
      trade: '水電',
      amount,
      spentOn: '2026-12-03',
    })
    const groups = payablesByPayee([payable(1, '阿明', '王宅', 30000), payable(2, '建材行', '王宅', 10000), payable(3, '阿明', '林宅', 20000)])
    expect(groups.map((g) => [g.payee, g.total, g.items.length])).toEqual([
      ['阿明', 50000, 2],
      ['建材行', 10000, 1],
    ])
    expect(payableMessage(groups[0])).toBe(
      '阿明您好，目前還沒付給您的款項整理如下：\n・王宅 水電 12/3（四） NT$ 30,000\n・林宅 水電 12/3（四） NT$ 20,000\n合計 NT$ 50,000，確認沒問題我再安排匯款，謝謝！',
    )
  })
})
