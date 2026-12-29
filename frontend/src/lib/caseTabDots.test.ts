import { describe, expect, it } from 'vitest'
import type { Case, CaseSummary } from '../api/types.ts'
import type { CaseAlert } from './caseAlerts.ts'
import { caseSummaryAlerts } from './caseSummaryAlerts.ts'
import { caseDots } from './caseTabDots.ts'
import type { TaskGroup } from './taskOrder.ts'
import { urgentKinds } from './caseUrgency.ts'
import { caseTabs, moneyViews, quoteViews, siteViews } from './caseTabs.ts'

const today = '2026-12-24'

const caseWith = (summary: Partial<CaseSummary>) =>
  ({ id: 7, archivedAt: null, acceptedAt: null, finishOn: '', summary: { confirmedQuoteTotal: 500000, pendingChangeTotal: 0, overduePaymentsCount: 0, openPunchItems: 0, pendingSelections: 0, ...summary } }) as Case

function lit(summary: Partial<CaseSummary>, keys: readonly { key: string }[] = caseTabs) {
  const c = caseWith(summary)
  return litBy(caseSummaryAlerts(c, today), urgentKinds(c, today), keys)
}

function litBy(alerts: CaseAlert[], urgent: TaskGroup[], keys: readonly { key: string }[] = caseTabs) {
  const dots = caseDots(alerts, urgent, today)
  return Object.fromEntries(keys.map(({ key }) => [key, keys === caseTabs ? dots.tab(key as never) : dots.view(key as never)]).filter(([, label]) => label))
}

describe('case tab dots', () => {
  it('is quiet when nothing waits', () => {
    expect(lit({})).toEqual({})
  })

  it.each<[Partial<CaseSummary>, Record<string, string>]>([
    [{ openAgreementQuestions: 2, openClientRequests: 2 }, { design: '先處理：業主對設計委託單的提問 2 項' }],
    [{ openDrawingQuestions: 1, openMeetingQuestions: 2, openClientRequests: 3 }, { design: '先處理：業主對圖面的提問 1 項，另有 1 件' }],
    [{ proposalsAsked: [6], listsAsked: ['needs'] }, { design: '先處理：業主請你修改需求清單，另有 1 件' }],
    [{ sizesToReview: 2 }, { design: '先處理：業主改了已用在圖上的家電尺寸 2 項' }],
    [{ openQuoteQuestions: 1, openClientRequests: 1 }, { quotes: '先處理：業主對報價單的提問 1 項' }],
    [{ overduePaymentsCount: 1, paymentOverdueDays: 3 }, { payments: '先處理：請款逾期未付 1 筆' }],
    [{ billingReady: 1 }, { payments: '先處理：可以請款 1 期' }],
    [{ openCrewIssues: 1, waitingCrewIssues: 1 }, { site: '先處理：師傅停下來等你回覆 1 件' }],
  ])('lights the tab where %j is handled and says what it is', (summary, expected) => {
    expect(lit(summary)).toEqual(expected)
  })

  it.each<[Partial<CaseSummary>]>([[{ openPunchItems: 3 }], [{ pendingSelections: 1 }], [{ pendingChangeTotal: 3000, clientTodos: 1 }], [{ depositsMissingRefundDate: 1 }], [{ pendingCrewClaims: 2 }]])('leaves the tab dark for what can wait (%j)', (summary) => {
    expect(lit(summary)).toEqual({})
  })

  it('lights the tab that a page of its own belongs to', () => {
    const goesTo = (to: string) => Object.keys(litBy([{ key: 'one', title: '一件事', opens: { to }, like: 'clientReplies' }], ['clientReplies']))
    expect(['/proposals/6', '/cases/7/cabinets', '/quotes/9?case=7', '/cases/7/change-orders/3', '/cases/7/settlement#client-refunds', '/cases/7?tab=schedule#schedule-4', '/cases/7/edit'].map(goesTo)).toEqual([
      ['design'], ['design'], ['quotes'], ['quotes'], ['payments'], ['site'], [],
    ])
  })

  it('does not light a tab for what is handled above the tabs', () => {
    expect(litBy([{ key: 'crew-request-1', title: '矽利康', opens: { section: 'crew-requests' }, like: 'crewRequests', dueOn: today }], ['crewRequests'])).toEqual({})
  })

  it('points only at the three most urgent things on a busy case', () => {
    const busy: Partial<CaseSummary> = {
      openCrewIssues: 1, waitingCrewIssues: 1, openQuoteQuestions: 1, openClientRequests: 1, listsAsked: ['needs'], sizesToReview: 1, overduePaymentsCount: 2, overdueDeposits: 1, billingReady: 1, openRepairs: 1, openPunchItems: 4, pendingSelections: 3,
    }
    expect(Object.keys(lit(busy))).toEqual(['design', 'quotes', 'site'])
    expect(caseSummaryAlerts(caseWith(busy), today).length).toBeGreaterThan(8)
  })

  it('lights the matching half inside the tab', () => {
    expect(lit({ openCrewIssues: 1, waitingCrewIssues: 1 }, siteViews)).toEqual({ schedule: '先處理：師傅停下來等你回覆 1 件' })
    expect(lit({ overdueDeposits: 1 }, moneyViews)).toEqual({ deposits: '先處理：押金到期未退 1 筆' })
    expect(lit({ openClientRequests: 1 }, quoteViews)).toEqual({ changes: '先處理：業主提問或調整 1 項' })
  })
})
