import { describe, expect, it } from 'vitest'
import type { PayeeAnnualExpense } from '../api/types.ts'
import { tradesByPaid, tradesInShort } from './payeeTrades.ts'

const paid = (trade: string, amount: number) => ({ trade, amount }) as PayeeAnnualExpense

describe('trades of a payee', () => {
  it('puts the trade paid the most first', () => {
    expect(tradesByPaid({ trades: ['拆除', '水電', '木作'], expenses: [paid('拆除', 5000), paid('水電', 20000), paid('木作', 8000), paid('木作', 9000)] })).toEqual(['水電', '木作', '拆除'])
  })

  it('names two and counts the rest from four trades on', () => {
    expect(tradesInShort(['水電', '木作', '油漆', '拆除'])).toBe('水電、木作 等\u00a04\u00a0種')
    expect(tradesInShort(['水電', '木作', '油漆'])).toBe('水電、木作、油漆')
    expect(tradesInShort([])).toBe('')
  })
})
