import { describe, expect, it } from 'vitest'
import type { Case } from '../api/types.ts'
import { caseStatusLine } from './caseStatus.ts'
import { noStopFacts } from './stopDays.ts'

const today = '2026-12-24'

const caseOf = (extra: object = {}, summary: object = {}) =>
  ({ startOn: '', finishOn: '', acceptedAt: null, needsPermit: false, permitStage: '', notes: '', warranty: null, summary: { confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false, ...summary }, ...extra }) as unknown as Case

describe('case status line', () => {
  it('is absent for a new case that has nothing to unfold', () => {
    expect(caseStatusLine(caseOf(), today, noStopFacts)).toBeNull()
  })

  it('shows every warning that is folded, so none goes unseen', () => {
    const late = caseOf(
      { finishOn: '2026-12-20', budget: 900_000, budgetQuote: { quoteId: 1, version: 1, status: 'confirmed', total: 1_000_000, taxRate: 0 } },
      { confirmedQuoteTotal: 800_000, contractTotal: 1_000_000, approvedChangeTotal: 200_000, changeOrderPercent: 25, changeOrderWarning: true },
    )
    expect(caseStatusLine(late, today, { count: 3, extendDays: 2 })).toEqual({ text: '預計 2026/12/20 完工，已超過 4 天・停工要延 2 天・追加減 25.0%・超出業主預算 NT$ 100,000', warning: true })
  })

  it('names the plan, then the warranty, then the notes, then the rest', () => {
    const warranty = { startsOn: '2026-01-01', endsOn: '2027-01-01', status: 'active', daysLeft: 300 }
    expect(caseStatusLine(caseOf({ finishOn: '2026-12-31', warranty }), today, noStopFacts)?.text).toBe('預計 2026/12/31 完工，剩 7 天')
    expect(caseStatusLine(caseOf({ warranty }), today, noStopFacts)?.text).toBe('保固 2026/01/01 起至 2027/01/01')
    expect(caseStatusLine(caseOf({ notes: '同住 4 人' }), today, noStopFacts)?.text).toBe('業主需求與備註')
    expect(caseStatusLine(caseOf({}, { designPaidTotal: 30_000 }), today, noStopFacts)).toEqual({ text: '工期與金額', warning: false })
    expect(caseStatusLine(caseOf(), today, { count: 1, extendDays: 0 })?.text).toBe('工期與金額')
  })
})
