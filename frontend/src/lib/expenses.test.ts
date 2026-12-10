import { describe, expect, it } from 'vitest'
import type { Expense } from '../api/types.ts'
import { grossMargin, totalsByPayee } from './expenses.ts'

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
})
