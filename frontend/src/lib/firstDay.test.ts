import { describe, expect, it } from 'vitest'
import type { Case } from '../api/types.ts'
import { firstDayCaseLimit, mightBeFirstDay } from './firstDay.ts'

function withSummary(summary: Partial<Case['summary']>): Case {
  return { id: 1, summary: { confirmedQuoteTotal: 0, quoteWaitingDays: null, ...summary } } as Case
}

describe('mightBeFirstDay', () => {
  it('holds for an empty account and a few cases without a visible quote', () => {
    expect(mightBeFirstDay([])).toBe(true)
    expect(mightBeFirstDay(Array.from({ length: firstDayCaseLimit }, () => withSummary({})))).toBe(true)
  })

  it('ends once there are many cases or a sent or confirmed quote', () => {
    expect(mightBeFirstDay(Array.from({ length: firstDayCaseLimit + 1 }, () => withSummary({})))).toBe(false)
    expect(mightBeFirstDay([withSummary({ quoteWaitingDays: 0 })])).toBe(false)
    expect(mightBeFirstDay([withSummary({ confirmedQuoteTotal: 300000 })])).toBe(false)
  })
})
