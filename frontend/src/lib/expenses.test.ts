import { describe, expect, it } from 'vitest'
import type { ChangeOrder, Expense, LineItemView, Quote } from '../api/types.ts'
import { budgetByTrade, grossMargin, totalsByPayee } from './expenses.ts'

function expense(id: number, payee: string, amount: number): Expense {
  return { id, caseId: 1, spentOn: '2026-12-01', payee, trade: '', amount, note: '', paid: true, photoIds: [], createdAt: '' }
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
      { trade: '泥作', budget: 150000, spent: 0, remaining: 150000 },
      { trade: '水電', budget: 120000, spent: 130000, remaining: -10000 },
      { trade: '未分工種', budget: 5000, spent: 1000, remaining: 4000 },
      { trade: '油漆', budget: 0, spent: 30000, remaining: -30000 },
    ])
    expect(budgetByTrade([], changeOrders, expenses)).toEqual([])
  })
})
