import { describe, expect, it } from 'vitest'
import type { Case, CaseSummary } from '../api/types.ts'
import { selectionPricesLabel, selectionPricesPath } from './selectionPrices.ts'

const summary = (confirmedQuoteTotal: number, ...owed: number[]) => ({ confirmedQuoteTotal, selectionPrices: owed.map((amount, index) => ({ id: index + 11, owed: amount })) }) as CaseSummary

describe('selection price reminders', () => {
  it.each([
    [[summary(0, 18_000)], '業主選的比報價貴，還沒放進報價'],
    [[summary(0, -3000)], '業主選的比報價便宜，還沒放進報價'],
    [[summary(0, 18_000, -3000)], '業主選的和報價有價差，還沒放進報價'],
    [[summary(900_000, 18_000)], '業主選的有價差，還沒開變更單'],
    [[summary(900_000, 18_000), summary(0, 500)], '業主選的有價差，還沒處理'],
  ])('names the next step for each stage', (summaries, label) => {
    expect(selectionPricesLabel(summaries)).toBe(label)
  })

  it('opens the only item before signing, otherwise the opened list', () => {
    const path = (of: CaseSummary) => selectionPricesPath({ id: 7, summary: of } as Case)
    expect(path(summary(0, 18_000))).toBe('/cases/7?tab=selections#selection-11')
    expect(path(summary(0, 18_000, 500))).toBe('/cases/7?tab=selections#selection-prices')
    expect(path(summary(900_000, 18_000))).toBe('/cases/7?tab=selections#selection-prices')
  })
})
