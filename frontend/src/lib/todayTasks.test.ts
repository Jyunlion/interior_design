import { describe, expect, it } from 'vitest'
import type { Case, CaseSummary, Payable } from '../api/types.ts'
import { todayTasks } from './todayTasks.ts'

function makeCase(id: number, name: string, summary: Partial<CaseSummary>): Case {
  return {
    id, name, clientName: '', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', warrantyStart: '',
    warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '', warranty: null, notes: '', createdAt: '', updatedAt: '', archivedAt: null,
    acceptedAt: null, acceptedBy: '', acceptanceSigned: false,
    summary: {
      confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false,
      paidTotal: 0, overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null,
      changeWaitingDays: null, ...summary,
    },
  }
}

const payable = (amount: number): Payable => ({ expenseId: amount, caseId: 1, caseName: '林宅', payee: '阿明', trade: '水電', amount, spentOn: '', paidOn: '', note: '', expectedPayOn: '2026-12-10', dueOn: '2026-12-10' })

describe('todayTasks', () => {
  it('is empty when nothing needs doing', () => {
    expect(todayTasks([makeCase(1, '林宅', {})], [])).toEqual([])
  })

  it('adds up billing, payables, reminders, crew claims and client replies across cases', () => {
    const cases = [
      makeCase(1, '林宅', { billingReady: 1, retentionDue: 1, clientRemindsDue: 2, pendingCrewClaims: 1, pendingTransferReports: 1 }),
      makeCase(2, '陳宅', { billingReady: 1, clientRemindsDue: 1, pendingCrewClaims: 2, openClientRequests: 1, appointmentRequests: 1 }),
      makeCase(3, '張宅', { billingReady: 1 }),
    ]
    expect(todayTasks(cases, [payable(20000), payable(9000)])).toEqual([
      { key: 'billing', label: '可以請款 4 期', detail: '林宅、陳宅 等 3 案', to: '/money' },
      { key: 'payables', label: '該付款 2 筆', detail: '合計 NT$ 29,000', to: '/money#payables' },
      { key: 'remind', label: '該提醒業主 2 案', detail: '林宅、陳宅', focus: 'remind' },
      { key: 'crewClaims', label: '師傅請款待核對 3 筆', detail: '林宅、陳宅', focus: 'crewClaims' },
      { key: 'clientReplies', label: '業主回覆待看 3 件', detail: '林宅、陳宅', focus: 'clientReplies' },
    ])
  })

  it('links straight to the case when only one case is involved', () => {
    const cases = [makeCase(7, '林宅', { billingReady: 1, clientRemindsDue: 1, pendingCrewClaims: 1, appointmentRequests: 1 }), makeCase(8, '陳宅', {})]
    expect(todayTasks(cases, []).map((task) => task.to)).toEqual(['/cases/7?tab=payments', '/cases/7#waiting-client', '/cases/7?tab=expenses', '/cases/7?tab=schedule'])
  })

  it('flags client supplied items due soon, filtering by case or linking to the list', () => {
    const one = [makeCase(7, '林宅', { clientItemsDue: 2 }), makeCase(8, '陳宅', {})]
    expect(todayTasks(one, [])).toEqual([{ key: 'clientItems', label: '業主自備品快到期 2 項', detail: '林宅', to: '/cases/7?tab=selections#client-items' }])
    const two = [makeCase(7, '林宅', { clientItemsDue: 2 }), makeCase(8, '陳宅', { clientItemsDue: 1 })]
    expect(todayTasks(two, [])).toEqual([{ key: 'clientItems', label: '業主自備品快到期 3 項', detail: '林宅、陳宅', focus: 'clientItems' }])
  })

  it('names the payee, amount and days past due when only one payment is due', () => {
    const claim: Payable = { ...payable(12000), payee: '王師傅', trade: '木作', expectedPayOn: '', claimRecordedOn: '2026-12-06', dueOn: '2026-12-13' }
    expect(todayTasks([], [claim], '2026-12-16')).toEqual([
      { key: 'payables', label: '該付 王師傅 NT$ 12,000（已過 3 天）', detail: '林宅・木作', to: '/money#payables' },
    ])
    expect(todayTasks([], [{ ...claim, trade: '', note: '尾款' }], '2026-12-13')[0]).toMatchObject({ label: '該付 王師傅 NT$ 12,000（今天到期）', detail: '林宅・尾款' })
  })
})
