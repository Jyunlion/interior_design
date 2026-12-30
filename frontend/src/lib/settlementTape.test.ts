import { describe, expect, it } from 'vitest'
import type { Settlement } from '../api/types.ts'
import { amountDue } from './settlement.ts'
import { settlementParts, settlementTape } from './settlementTape.ts'

const base: Settlement = {
  quote: { version: 1, subtotal: 1000000, discount: 0, total: 1000000 },
  changes: [], addedTotal: 0, deductedTotal: 0, contractTotal: 1000000, payments: [], paidTotal: 0, balance: 1000000,
  retention: [], retentionHeld: 0, dueNow: 1000000, designFees: [], designFeeTotal: 0, designPaidTotal: 0, designBalance: 0,
}

function settle(part: Partial<Settlement>): Settlement {
  const mixed = { ...base, ...part }
  const contractTotal = mixed.quote.total + mixed.addedTotal + mixed.deductedTotal
  const balance = contractTotal - mixed.paidTotal - (mixed.waivedTotal ?? 0)
  return { ...mixed, contractTotal, balance, dueNow: balance - mixed.retentionHeld }
}

const lengthOf = (pieces: { percent: number }[]) => Math.round(pieces.reduce((sum, { percent }) => sum + percent, 0))
const minus = new Set(['deducted', 'received', 'waived', 'held'])

describe('the settlement as one sum', () => {
  const cases = {
    'nothing paid': settle({}),
    'added, deducted, waived and held back': settle({ addedTotal: 80000, deductedTotal: -30000, paidTotal: 700000, waivedTotal: 50, retentionHeld: 50000 }),
    'fully paid': settle({ paidTotal: 1000000 }),
    overpaid: settle({ deductedTotal: -100000, paidTotal: 1000000 }),
  }

  it.each(Object.entries(cases))('adds up and draws both rows equally long: %s', (_name, settlement) => {
    const sum = settlementParts(settlement, []).reduce((total, { key, amount }) => total + (minus.has(key) ? -amount : amount), 0)
    expect(sum).toBe(settlement.dueNow)
    const { whole, split } = settlementTape(settlement)
    expect(lengthOf(split)).toBe(100)
    expect(lengthOf(whole)).toBe(settlement.dueNow < 0 ? 91 : 100)
  })

  it('leaves out what does not apply and keeps the refund in the sum', () => {
    expect(settlementParts(base, []).map(({ key }) => key)).toEqual(['contract', 'received'])
    const refunds = [{ amount: 100000 }]
    expect(settlementParts(cases.overpaid, refunds).at(-1)).toMatchObject({ key: 'refunded', amount: 100000 })
    expect(amountDue(cases.overpaid, refunds).amount).toBe(0)
  })
})
