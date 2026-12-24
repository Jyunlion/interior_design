import { describe, expect, it } from 'vitest'
import type { Case, CaseSummary } from '../api/types.ts'
import { quoteViewDot, siteViewDot, tabDotLabel } from './caseTabDots.ts'
import { caseTabs } from './caseTabs.ts'

const caseWith = (summary: Partial<CaseSummary>) => ({ summary: { pendingChangeTotal: 0, overduePaymentsCount: 0, openPunchItems: 0, pendingSelections: 0, ...summary } }) as Case

const dots = (summary: Partial<CaseSummary>) => Object.fromEntries(caseTabs.map(({ key }) => [key, tabDotLabel(caseWith(summary), key)]).filter(([, label]) => label))

describe('case tab dots', () => {
  it('is quiet when nothing waits', () => {
    expect(dots({})).toEqual({})
  })

  it.each<[Partial<CaseSummary>, Record<string, string>]>([
    [{ openAgreementQuestions: 2 }, { design: '業主對設計委託的提問 2 則待回覆' }],
    [{ proposalsAsked: [6], listsAsked: ['needs'] }, { design: '業主請你修改 2 份' }],
    [{ needsToReview: 1, sizesToReview: 2 }, { design: '業主的補充 3 項還沒看過' }],
    [{ clientItemsDue: 2 }, { design: '業主自備品 2 項快到期' }],
    [{ materialOrdersOverdue: 1 }, { design: '材料到貨要追 1 項' }],
    [{ pendingSelections: 1 }, { design: '有待業主確認的選材' }],
    [{ openQuoteQuestions: 1, openContractQuestions: 1 }, { quotes: '業主簽名前的提問 2 則待回覆' }],
    [{ pendingChangeTotal: -3000 }, { quotes: '需要處理' }],
    [{ openCrewIssues: 1 }, { site: '師傅回報現場問題 1 件待處理' }],
    [{ openCrewRequests: 3 }, { site: '師傅要的東西 3 項待處理' }],
    [{ openPunchItems: 1 }, { punch: '需要處理' }],
    [{ pendingCrewClaims: 1 }, { payments: '師傅請款 1 筆待核對' }],
  ])('marks the tab where %j is handled', (summary, expected) => {
    expect(dots(summary)).toEqual(expected)
  })

  it('says inside the tab which half waits', () => {
    const c = caseWith({ pendingChangeTotal: 5000, openCrewIssues: 1 })
    expect([quoteViewDot(c, 'quotes'), quoteViewDot(c, 'changes'), siteViewDot(c, 'logs'), siteViewDot(c, 'schedule')]).toEqual(['', '有待簽的變更單', '', '有待處理的現場問題'])
  })
})
