import { describe, expect, it } from 'vitest'
import type { Case, CaseSummary, Payable, ReadinessGap, StopNotice } from '../api/types.ts'
import { todayTasks } from './todayTasks.ts'
import { todayTaskOrder } from './taskOrder.ts'
import type { TodayFocus } from './caseFocus.ts'
import { focusPath, focusLabels, focusReason } from './caseFocus.ts'

function makeCase(id: number, name: string, summary: Partial<CaseSummary>): Case {
  return {
    id, name, clientName: '', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', warrantyStart: '',
    warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '', offWeekdays: [0], workOnHolidays: false, extraOffDates: [], workHours: '', warranty: null, notes: '', createdAt: '', updatedAt: '', archivedAt: null,
    acceptedAt: null, acceptedBy: '', acceptanceSigned: false,
    summary: {
      confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false,
      paidTotal: 0, overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null,
      ...summary,
    },
  }
}

const payable = (amount: number): Payable => ({ expenseId: amount, caseId: 1, caseName: '林宅', payee: '阿明', trade: '水電', amount, spentOn: '', paidOn: '', note: '', expectedPayOn: '2026-12-10', dueOn: '2026-12-10' })

describe('todayTasks warranty check-in', () => {
  const expiring = (id: number, name: string, daysLeft: number) => ({
    ...makeCase(id, name, { warrantyCheckinDue: 1 }),
    warranty: { startsOn: '2025-12-01', endsOn: '2026-12-31', daysLeft, status: 'expiring' as const },
  })

  it('names the days left and the case, linking to the check-in', () => {
    expect(todayTasks([expiring(7, '林宅', 12), makeCase(8, '陳宅', {})], [])).toEqual([
      { key: 'warrantyCheckin', label: '保固 12 天後到期：林宅', detail: '傳 LINE 邀業主檢查並報修', to: '/cases/7#warranty-checkin' },
    ])
    expect(todayTasks([expiring(7, '林宅', 0)], [])[0].label).toBe('保固今天到期：林宅')
  })

  it('groups several cases into one task', () => {
    expect(todayTasks([expiring(7, '林宅', 12), expiring(8, '陳宅', 3)], [])).toEqual([
      { key: 'warrantyCheckin', label: '保固快到期 2 案', detail: '林宅、陳宅' },
    ])
  })
})

describe('todayTasks readiness before a crew starts', () => {
  const unready = (startsOn: string, gaps: ReadinessGap[]) => ({ crewReadiness: [{ assignmentId: 41, trade: '泥作', startsOn, gaps }] })
  const selections: ReadinessGap = { kind: 'selections', names: ['壁磚'], sent: true }
  const drawing: ReadinessGap = { kind: 'drawing', id: 2, names: ['平面圖 第 1 版'] }
  const material: ReadinessGap = { kind: 'material', id: 3, names: ['地磚'], dueOn: '2026-12-26' }

  it('gathers everything a crew lacks into one row instead of repeating it in the reminder, drawing and material rows', () => {
    const one = [
      makeCase(7, '林宅', { ...unready('2026-12-24', [selections, material, drawing]), clientRemindsDue: 2, drawingRemindsDue: 1, drawingRemindsBlocking: 1, selectionRemindsDue: 1, materialOrdersLate: 1, materialOrdersBlocking: 1 }),
      makeCase(8, '陳宅', {}),
    ]
    expect(todayTasks(one, [], '2026-12-21')).toEqual([
      { key: 'crewReadiness', label: '林宅・進場前還缺東西', detail: '泥作 12/24（四）進場，還缺 地磚、1 項選材、1 份圖面簽名', to: '/cases/7?tab=schedule#schedule-41' },
    ])
  })

  it('does not ask twice about an outlet list the electrician waits for', () => {
    const reminders = { clientRemindsDue: 1, outletRemindsDue: 1 }
    expect(todayTasks([makeCase(7, '林宅', { ...unready('2026-12-24', [{ kind: 'outlets', sent: true }]), ...reminders })], [], '2026-12-21').map(({ key }) => key)).toEqual(['crewReadiness'])
    expect(todayTasks([makeCase(7, '林宅', reminders)], [], '2026-12-21').map(({ key }) => key)).toEqual(['remind'])
  })

  it('does not ask twice about a cabinet list the carpenter waits for', () => {
    const reminders = { clientRemindsDue: 1, cabinetRemindsDue: 1 }
    expect(todayTasks([makeCase(7, '林宅', { ...unready('2026-12-24', [{ kind: 'cabinets', sent: true }]), ...reminders })], [], '2026-12-21').map(({ key }) => key)).toEqual(['crewReadiness'])
    expect(todayTasks([makeCase(7, '林宅', reminders)], [], '2026-12-21').map(({ key }) => key)).toEqual(['remind'])
  })

  it('opens the outlet list the client added to', () => {
    expect(todayTasks([makeCase(7, '林宅', { outletsToReview: 2 })], [], '2026-12-21')[0].to).toBe('/cases/7/outlets')
    expect(todayTasks([makeCase(7, '林宅', { cabinetsToReview: 2 })], [], '2026-12-21')[0].to).toBe('/cases/7/cabinets')
    const [asked] = todayTasks([makeCase(7, '林宅', { needsToReview: 1, listsAsked: ['cabinets'] })], [], '2026-12-21')
    expect(asked.to).toBe('/cases/7/cabinets')
    expect(focusReason(makeCase(7, '林宅', { needsToReview: 1, listsAsked: ['cabinets'] }), 'clientReplies')).toBe('業主請你修改 1 份清單、需求清單的補充 1 項')
    const proposalAsked = makeCase(7, '林宅', { proposalsAsked: [4] })
    expect(todayTasks([proposalAsked], [], '2026-12-21')[0].to).toBe('/proposals/4')
    expect(focusReason(proposalAsked, 'clientReplies')).toBe('業主請你修改 1 份設計提案')
  })

  it('still lists a waiting drawing that no upcoming crew needs', () => {
    const tasks = todayTasks([makeCase(7, '林宅', { ...unready('2026-12-24', [drawing]), clientRemindsDue: 2, drawingRemindsDue: 2, drawingRemindsBlocking: 1 })], [], '2026-12-21')
    expect(tasks.map(({ key, label }) => [key, label])).toContainEqual(['drawings', '圖面該提醒業主確認 1 份'])
  })

  it('keeps reminders and material orders that no upcoming crew waits for', () => {
    const one = [makeCase(7, '林宅', { ...unready('2026-12-24', [selections]), clientRemindsDue: 3, drawingRemindsDue: 1, selectionRemindsDue: 1, materialOrdersOverdue: 2, materialOrdersBlocking: 1 })]
    expect(todayTasks(one, [], '2026-12-21').map((task) => [task.key, task.label])).toEqual([
      ['crewReadiness', '林宅・進場前還缺東西'], ['remind', '該提醒業主 1 案'], ['drawings', '圖面該提醒業主確認 1 份'], ['materialOrders', '材料到貨要追 1 項'],
    ])
  })

  it('still opens the overview when the material orders of two cases need chasing', () => {
    const two = [makeCase(7, '林宅', { ...unready('2026-12-24', [material]), materialOrdersLate: 1, materialOrdersBlocking: 1 }), makeCase(8, '陳宅', { materialOrdersOverdue: 1 })]
    expect(todayTasks(two, [], '2026-12-21').at(-1)).toEqual({ key: 'materialOrders', label: '材料到貨要追 1 項', detail: '陳宅', to: '/materials' })
  })

  it('uses one row for several cases, soonest first', () => {
    const two = [makeCase(7, '林宅', unready('2026-12-26', [drawing])), makeCase(8, '陳宅', unready('2026-12-23', [selections]))]
    expect(todayTasks(two, [], '2026-12-21')).toEqual([
      { key: 'crewReadiness', label: '進場前還缺東西 2 案', detail: '陳宅 泥作 12/23（三）、林宅 泥作 12/26（六）' },
    ])
  })
})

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
      { key: 'payables', label: '該付款 2 筆', detail: '合計 NT$ 29,000', to: '/money#payables' },
      { key: 'transferReports', label: '業主已回報匯款，等你確認 1 筆', detail: '林宅', to: '/cases/1?tab=payments' },
      { key: 'billing', label: '可以請款 4 期', detail: '林宅、陳宅 等 3 案', to: '/money#billable' },
      { key: 'remind', label: '該提醒業主 2 案', detail: '林宅、陳宅' },
      { key: 'crewClaims', label: '師傅請款待核對 3 筆', detail: '林宅、陳宅' },
      { key: 'clientReplies', label: '業主回覆待看 2 件', detail: '陳宅', to: '/cases/2?tab=visits' },
    ])
  })

  it('says what must be ordered by when, and gathers several cases in one row', () => {
    const tileDue = { name: '客浴 地磚', trade: '泥作', crewStartsOn: '2027-01-08', orderBy: '2026-12-25' }
    const lampDue = { name: '主燈', trade: '水電', crewStartsOn: '2026-12-29', orderBy: '' }
    const lin = makeCase(7, '林宅', { selectionsToOrder: [tileDue, lampDue] })
    const chen = makeCase(8, '陳宅', { selectionsToOrder: [lampDue] })
    expect(todayTasks([lin], [], '2026-12-22')).toEqual([{ key: 'selectionsToOrder', label: '選材該下訂 2 項', detail: '林宅・最晚 12/25（五）訂', to: '/cases/7?tab=selections#selections-to-order' }])
    expect(todayTasks([chen], [], '2026-12-22')[0]).toMatchObject({ label: '選材該下訂：主燈', detail: '陳宅・水電 12/29（二）進場，還沒填交期' })
    expect(todayTasks([lin, chen], [], '2026-12-22')).toEqual([{ key: 'selectionsToOrder', label: '選材該下訂 3 項', detail: '林宅、陳宅' }])
  })

  it('says how many drawings wait in all when only some are due for a reminder', () => {
    const drawings = todayTasks([makeCase(7, '林宅', { clientRemindsDue: 3, drawingRemindsDue: 3, drawingsWaiting: 4 })], []).find(({ key }) => key === 'drawings')
    expect(drawings).toMatchObject({ label: '圖面該提醒業主確認 3 份', detail: '林宅・共 4 份在等業主' })
  })

  it('tells unsent links from unsent edits and names those listed under another reminder', () => {
    const unsent = todayTasks([makeCase(7, '林宅', { unsentShares: 3, unsentEdits: 1, unsentSharesBlocking: 1 })], []).find(({ key }) => key === 'unsentShares')
    expect(unsent).toMatchObject({ label: '連結或修改還沒傳給業主 3 份', detail: '林宅・2 份連結還沒傳、1 份修改還沒傳・另 1 份列在「進場前還缺東西」' })
  })

  it('links straight to the case when only one case is involved', () => {
    const cases = [makeCase(7, '林宅', { billingReady: 1, clientRemindsDue: 1, pendingCrewClaims: 1, appointmentRequests: 1 }), makeCase(8, '陳宅', {})]
    expect(todayTasks(cases, []).map((task) => task.to)).toEqual(['/cases/7?tab=payments#billing-due', '/cases/7#waiting-client', '/cases/7?tab=expenses#crew-claims', '/cases/7?tab=visits'])
  })

  it.each([
    ['crewIssuesWaiting', { openCrewIssues: 2, waitingCrewIssues: 2 }, '師傅停下來等你回覆 2 件'],
    ['unsentShares', { unsentShares: 1 }, '連結做好了，還沒傳給業主 1 份'],
    ['unsentShares', { unsentShares: 1, unsentEdits: 1 }, '有修改還沒傳給業主 1 份'],
    ['unsentShares', { unsentShares: 3, unsentEdits: 1 }, '連結或修改還沒傳給業主 3 份'],
    ['remind', { clientRemindsDue: 3, clientRemindsExpired: 1, drawingRemindsDue: 1 }, '該提醒業主 1 件'],
    ['clientLate', { clientRemindsDue: 3, clientRemindsExpired: 1, changeReplyOverdue: 1, drawingRemindsDue: 1 }, '1 份已過期，先延長期限，變更單超過回覆期限 1 張'],
    ['clientLate', { clientRemindsDue: 1, quoteExpiresInDays: 0 }, '報價今天到期'],
    ['transferReports', { pendingTransferReports: 1 }, '業主已回報匯款，等你確認 1 筆'],
    ['overduePayments', { overduePaymentsCount: 2, paymentOverdueDays: 12, paymentOverdueCount: 2 }, '請款逾期 12 天（2 筆）'],
    ['crewRequests', { openCrewRequests: 3 }, '師傅要的東西 3 項'],
    ['crewRequests', { openCrewRequests: 2, nextCrewRequest: { item: '矽利康', quantity: '2 支', neededOn: '2026-12-19' } }, '師傅要的：矽利康（2 支），明天要（共 2 項）'],
    ['crewReports', { overdueCrewReports: 2 }, '師傅沒回報完工 2 組'],
    ['changeTotal', { changeOrderWarning: true }, '追加減已超過原報價 20%'],
    ['profitDrop', { profitDrop: { level: 'below_target', profit: 15000, revenue: 100000, targetPercent: 20 } }, '預估毛利剩 15%，低於目標 20%'],
    ['profitDrop', { profitDrop: { level: 'loss', profit: -10000, revenue: 100000, targetPercent: 20, atMost: true } }, '照現在的成本至少會虧 NT$ 10,000'],
    ['drawings', { clientRemindsDue: 1, drawingRemindsDue: 1 }, '圖面該提醒業主確認 1 份'],
    ['clientReplies', { appointmentRequests: 1, openClientRequests: 2 }, '業主提問或調整 2 項、業主想改到場時間 1 個'],
    ['materialOrders', { materialOrdersOverdue: 1, materialOrdersLate: 2 }, '材料逾期未到 1 項、材料到貨晚於進場 2 項'],
    ['unpaidLabor', { unpaidLabor: 1, unpaidLaborAmount: 5000 }, '點工還沒記工資 1 位・NT$ 5,000'],
    ['delayRisk', { delayRisks: [{ kind: 'finishSoon', finishOn: '2026-12-25', workdaysLeft: 3, unfinished: 2 }] }, '完工日 12/25（五） 剩 3 個工作天，還有 2 組工班沒完工'],
    ['crewReadiness', { crewReadiness: [{ assignmentId: 1, trade: '木作', crewName: '阿德', startsOn: '2026-12-20', gaps: [{ kind: 'selections', names: ['客廳地板'] }] }] }, '木作 12/20（日）進場，還缺 1 項選材'],
    ['selectionsToOrder', { selectionsToOrder: [{ name: '客浴 地磚', trade: '泥作', crewStartsOn: '2026-12-30', orderBy: '2026-12-16' }] }, '選材該下訂：客浴 地磚，12/16（三）就該訂了'],
    ['feedback', { feedbackDue: 1 }, '驗收滿 7 天還沒留回饋'],
    ['weeklyReport', { weeklyReport: { due: true } }, '本週進度還沒傳'],
  ] as [TodayFocus, Partial<Case['summary']>, string][])('says why a case is listed under %s', (focus, summary, reason) => {
    expect(focusReason(makeCase(7, '林宅', summary), focus, '2026-12-18')).toBe(reason)
  })

  it('has a reason and a place to open for every kind of row that lists cases', () => {
    const c = makeCase(7, '林宅', {})
    for (const focus of Object.keys(focusLabels) as TodayFocus[]) {
      if (focus !== 'crewReadiness') {
        expect(typeof focusReason(c, focus)).toBe('string')
      }
      expect(focusPath(c, focus)).toMatch(/^\/cases\/7/)
    }
  })

  it('counts an unanswered question once and opens the document it is about', () => {
    const about = (summary: Partial<Case['summary']>) => todayTasks([makeCase(7, '林宅', { openClientRequests: 1, ...summary })], [])
    expect(about({ openQuoteQuestions: 1 })).toEqual([{ key: 'clientReplies', label: '業主回覆待看 1 件', detail: '林宅', to: '/cases/7?tab=quotes' }])
    expect(about({ openAgreementQuestions: 1 })).toEqual([{ key: 'clientReplies', label: '業主回覆待看 1 件', detail: '林宅', to: '/cases/7?tab=design-agreement' }])
    expect(about({})[0].to).toBe('/cases/7?tab=changes')
  })

  it('flags client supplied items due soon, linking to the list of the only case', () => {
    const one = [makeCase(7, '林宅', { clientItemsDue: 2 }), makeCase(8, '陳宅', {})]
    expect(todayTasks(one, [])).toEqual([{ key: 'clientItems', label: '業主自備品快到期 2 項', detail: '林宅', to: '/cases/7?tab=selections#client-items' }])
    const two = [makeCase(7, '林宅', { clientItemsDue: 2 }), makeCase(8, '陳宅', { clientItemsDue: 1 })]
    expect(todayTasks(two, [])).toEqual([{ key: 'clientItems', label: '業主自備品快到期 3 項', detail: '林宅、陳宅' }])
  })

  it('adds one row for material orders to chase, counting overdue and late orders', () => {
    const one = [makeCase(7, '林宅', { materialOrdersOverdue: 1, materialOrdersLate: 2 }), makeCase(8, '陳宅', {})]
    expect(todayTasks(one, [])).toEqual([{ key: 'materialOrders', label: '材料到貨要追 3 項', detail: '林宅', to: '/cases/7?tab=selections#material-orders' }])
    const two = [makeCase(7, '林宅', { materialOrdersLate: 1 }), makeCase(8, '陳宅', { materialOrdersOverdue: 1 }), makeCase(9, '張宅', { clientItemsDue: 1 })]
    expect(todayTasks(two, []).map((task) => [task.key, task.label, task.to])).toEqual([
      ['clientItems', '業主自備品快到期 1 項', '/cases/9?tab=selections#client-items'],
      ['materialOrders', '材料到貨要追 2 項', '/materials'],
    ])
  })

  it('names the payee, amount and days past due when only one payment is due', () => {
    const claim: Payable = { ...payable(12000), payee: '王師傅', trade: '木作', expectedPayOn: '', claimRecordedOn: '2026-12-06', dueOn: '2026-12-13' }
    expect(todayTasks([], [claim], '2026-12-16')).toEqual([
      { key: 'payables', label: '該付 王師傅 NT$ 12,000（已過 3 天）', detail: '林宅・木作', to: '/money#payables' },
    ])
    expect(todayTasks([], [{ ...claim, trade: '', note: '尾款' }], '2026-12-13')[0]).toMatchObject({ label: '該付 王師傅 NT$ 12,000（今天到期）', detail: '林宅・尾款' })
  })

  it('says which selection the client should decide by when, unless the crew row already lists it', () => {
    const decisions = [{ location: '客浴', item: '地磚', by: '2026-12-13' }, { location: '', item: '門檻', by: '2026-12-15' }, { location: '主臥', item: '地板', by: '2027-01-10' }]
    const summary = (count: number, extra: Partial<CaseSummary> = {}) => ({ clientRemindsDue: 1, selectionRemindsDue: 1, selectionDecisions: decisions.slice(0, count), ...extra }) as CaseSummary
    const reason = (count: number, extra?: Partial<CaseSummary>, today = '2026-12-11') => {
      const [task, ...others] = todayTasks([makeCase(7, '林宅', summary(count, extra))], [], today)
      expect(others).toEqual([])
      return [task.key, focusReason(makeCase(7, '林宅', summary(count, extra)), task.key as TodayFocus, today)]
    }
    expect(reason(1)).toEqual(['remind', '該提醒業主 1 件，客浴・地磚 12/13（日）前要決定'])
    expect(reason(3, {}, '2026-12-12')).toEqual(['clientLate', '2 項選材要決定，最早 12/13（日）'])
    expect(reason(1, {}, '2026-12-12')).toEqual(['clientLate', '客浴・地磚 12/13（日）前要決定'])
    expect(reason(1, {}, '2026-12-14')).toEqual(['clientLate', '客浴・地磚 12/13（日）就該決定了'])
    expect(reason(1, {}, '2026-12-01')).toEqual(['remind', '該提醒業主 1 件'])
    expect(reason(1, { selectionRemindsDue: 0 }, '2026-12-14')).toEqual(['remind', '該提醒業主 1 件'])
  })

  it('lists drawings waiting on the client apart from other reminders, linking to the documents tab', () => {
    const one = [makeCase(7, '林宅', { clientRemindsDue: 2, drawingRemindsDue: 1 }), makeCase(8, '陳宅', { clientRemindsDue: 1, drawingRemindsDue: 1 })]
    expect(todayTasks(one, [])).toEqual([
      { key: 'remind', label: '該提醒業主 1 案', detail: '林宅', to: '/cases/7#waiting-client' },
      { key: 'drawings', label: '圖面該提醒業主確認 2 份', detail: '林宅、陳宅' },
    ])
    expect(todayTasks([makeCase(8, '陳宅', { clientRemindsDue: 1, drawingRemindsDue: 1 })], [])).toEqual([
      { key: 'drawings', label: '圖面該提醒業主確認 1 份', detail: '陳宅', to: '/cases/8?tab=documents' },
    ])
  })

  it('flags day-rate wages not yet recorded, linking to the schedule row when only one crew is involved', () => {
    const one = [makeCase(7, '林宅', { unpaidLabor: 1, unpaidLaborAmount: 7500, unpaidLaborScheduleId: 41 })]
    expect(todayTasks(one, [])).toEqual([
      { key: 'unpaidLabor', label: '點工還沒記工資 1 位', detail: '林宅・共 NT$ 7,500', to: '/cases/7?tab=schedule#schedule-41' },
    ])
    const twoCrews = [makeCase(7, '林宅', { unpaidLabor: 2, unpaidLaborAmount: 9000, unpaidLaborScheduleId: 41 })]
    expect(todayTasks(twoCrews, [])[0]).toMatchObject({ label: '點工還沒記工資 2 位', to: '/cases/7?tab=schedule' })
    const twoCases = [...one, makeCase(8, '陳宅', { unpaidLabor: 1, unpaidLaborAmount: 2000, unpaidLaborScheduleId: 52 })]
    expect(todayTasks(twoCases, [])[0]).toEqual({ key: 'unpaidLabor', label: '點工還沒記工資 2 位', detail: '林宅、陳宅・共 NT$ 9,500' })
  })

  it('lists crews whose accident insurance runs out within 14 days, after crew claims', () => {
    const one = [makeCase(7, '林宅', { crewInsuranceDue: 1, pendingCrewClaims: 1 })]
    expect(todayTasks(one, []).map((task) => task.key)).toEqual(['crewClaims', 'crewInsurance'])
    expect(todayTasks(one, [])[1]).toEqual({ key: 'crewInsurance', label: '師傅意外險快到期 1 位', detail: '林宅', to: '/cases/7?tab=schedule' })
    const two = [makeCase(7, '林宅', { crewInsuranceDue: 1 }), makeCase(8, '陳宅', { crewInsuranceDue: 2 })]
    expect(todayTasks(two, [])).toEqual([{ key: 'crewInsurance', label: '師傅意外險快到期 3 位', detail: '林宅、陳宅' }])
  })

  it('lists crew done reports waiting for confirmation right after crew claims', () => {
    const one = [makeCase(7, '林宅', { crewDoneToConfirm: 2, pendingCrewClaims: 1, crewInsuranceDue: 1 })]
    expect(todayTasks(one, []).map((task) => task.key)).toEqual(['crewClaims', 'crewDone', 'crewInsurance'])
    expect(todayTasks(one, [])[1]).toEqual({ key: 'crewDone', label: '師傅完工待確認 2 項', detail: '林宅', to: '/cases/7?tab=schedule' })
    const waiting = [makeCase(7, '林宅', { crewPayUnset: [41, 42] })]
    expect(todayTasks(waiting, [])).toEqual([{ key: 'crewPayUnset', label: '師傅做完了，等你填工錢 2 位', detail: '林宅', to: '/cases/7?tab=schedule#crew-pay-41' }])
    const two = [makeCase(7, '林宅', { crewDoneToConfirm: 1 }), makeCase(8, '陳宅', { crewDoneToConfirm: 2 })]
    expect(todayTasks(two, [])).toEqual([{ key: 'crewDone', label: '師傅完工待確認 3 項', detail: '林宅、陳宅' }])
  })

  it('counts a crew once when it is scheduled on several cases', () => {
    const cases = [makeCase(7, '林宅', { crewInsuranceDue: 2, crewInsuranceContactIds: [1, 2] }), makeCase(8, '陳宅', { crewInsuranceDue: 1, crewInsuranceContactIds: [2] })]
    expect(todayTasks(cases, [])).toEqual([{ key: 'crewInsurance', label: '師傅意外險快到期 2 位', detail: '林宅、陳宅' }])
  })

  it('asks for feedback a week after acceptance and points to invoices ready to issue', () => {
    const cases = [makeCase(7, '林宅', { feedbackDue: 1, invoiceReady: 2 }), makeCase(8, '陳宅', { invoiceReady: 1 })]
    expect(todayTasks(cases, [])).toEqual([
      { key: 'feedback', label: '驗收滿 7 天還沒留回饋 1 案', detail: '林宅', to: '/cases/7?tab=punch#case-feedback' },
      { key: 'invoiceReady', label: '可以開發票了：3 筆收款已有業主發票資訊', detail: '林宅、陳宅', to: '/money#uninvoiced' },
    ])
  })

  describe('resume after a stop notice', () => {
    const resumeNotice = (confirmedAt: string | null): StopNotice => ({
      id: 8, title: '春節停工公告', startsOn: '2027-02-05', endsOn: '2027-02-14', message: '', billing: [], createdAt: '', updatedAt: '',
      cases: [],
      resume: {
        cases: [
          {
            caseId: 1, name: '林宅', clientName: '', address: '', workHours: '', resumesOn: '2027-02-15', firstWeekEndsOn: '2027-02-23',
            crews: [
              { assignmentId: 11, trade: '木作', crewName: '阿木', entersOn: '2027-02-15', startsOn: '2027-02-15', endsOn: '2027-02-20', confirmedAt },
              { assignmentId: 12, trade: '油漆', crewName: '阿漆', entersOn: '2027-02-18', startsOn: '2027-02-18', endsOn: '2027-02-19', confirmedAt: null },
            ],
          },
          { caseId: 2, name: '陳宅', clientName: '', address: '', workHours: '', resumesOn: '2027-02-15', firstWeekEndsOn: '2027-02-23', crews: [] },
        ],
      },
    })

    it('counts crews in the first resume week who have not confirmed entry', () => {
      expect(todayTasks([], [], '2027-02-12', [resumeNotice(null)])).toEqual([
        { key: 'resume-8', label: '復工：2 位師傅還沒確認進場', detail: '春節停工公告・林宅', to: '/studio/stop-notices' },
      ])
      expect(todayTasks([], [], '2027-02-12', [resumeNotice('2027-02-12T01:00:00Z')])[0].label).toBe('復工：1 位師傅還沒確認進場')
    })

    it('stays quiet outside the resume window or when everyone confirmed', () => {
      expect(todayTasks([], [], '2027-02-12', [{ ...resumeNotice(null), resume: null }])).toEqual([])
      const confirmed = resumeNotice('2027-02-12T01:00:00Z')
      confirmed.resume?.cases[0].crews.forEach((crew) => (crew.confirmedAt = '2027-02-12T01:00:00Z'))
      expect(todayTasks([], [], '2027-02-12', [confirmed])).toEqual([])
    })
  })

  describe('stop notices', () => {
    const sentAt = '2026-12-19T01:00:00Z'
    const notice = (overrides: Partial<StopNotice>): StopNotice => ({
      id: 7, title: '春節停工公告', startsOn: '2027-01-05', endsOn: '2027-01-14', message: '', billing: [], createdAt: '', updatedAt: '',
      cases: [
        { caseId: 1, name: '林宅', clientName: '', clientSentAt: sentAt, crews: [{ assignmentId: 11, trade: '木作', crewName: '阿木', startsOn: '', endsOn: '', sentAt: null }] },
        { caseId: 2, name: '陳宅', clientName: '', clientSentAt: null, crews: [] },
        { caseId: 3, name: '王宅', clientName: '', clientSentAt: sentAt, crews: [] },
      ],
      ...overrides,
    })

    it('counts cases whose client or crew text is still unsent while the notice is within 14 days or running', () => {
      const tasks = todayTasks([], [], '2026-12-22', [notice({})])
      expect(tasks).toEqual([
        { key: 'stopNotice-7', label: '春節停工公告：還有 2 案沒通知', detail: '1/5（二）～1/14（四）停工・林宅、陳宅', to: '/studio/stop-notices' },
      ])
      expect(todayTasks([], [], '2027-01-08', [notice({})])).toHaveLength(1)
    })

    it('stays quiet when the notice is far away, over, or fully sent', () => {
      expect(todayTasks([], [], '2026-12-19', [notice({})])).toEqual([])
      expect(todayTasks([], [], '2027-01-15', [notice({})])).toEqual([])
      const sent = notice({ cases: [{ caseId: 3, name: '王宅', clientName: '', clientSentAt: sentAt, crews: [{ assignmentId: 12, trade: '水電', crewName: '', startsOn: '', endsOn: '', sentAt }] }] })
      expect(todayTasks([], [], '2026-12-22', [sent])).toEqual([])
    })
  })
})

describe('todayTasks delay risk', () => {
  const unreported = { kind: 'unreported' as const, assignmentId: 3, trade: '水電', endsOn: '2026-12-18' }
  const finishSoon = { kind: 'finishSoon' as const, finishOn: '2026-12-28', workdaysLeft: 6, unfinished: 2 }

  it('names a single case with its reason and opens the schedule tab', () => {
    expect(todayTasks([makeCase(7, '林宅', { delayRisks: [finishSoon, unreported] }), makeCase(8, '陳宅', {})], [])).toEqual([
      {
        key: 'delayRisk',
        label: '林宅・可能延誤',
        detail: '完工日 12/28（一） 剩 6 個工作天，還有 2 組工班沒完工（共 2 項）',
        to: '/cases/7?tab=schedule#delay-risk',
      },
    ])
  })

  it('counts cases when several are at risk', () => {
    expect(todayTasks([makeCase(7, '林宅', { delayRisks: [unreported] }), makeCase(8, '陳宅', { delayRisks: [finishSoon] })], [])).toEqual([
      { key: 'delayRisk', label: '可能延誤 2 案', detail: '林宅、陳宅' },
    ])
  })
})

describe('todayTasks order', () => {
  const notice: StopNotice = {
    id: 5, title: '春節停工', startsOn: '2026-12-24', endsOn: '2026-12-26', message: '', billing: [], createdAt: '', updatedAt: '',
    cases: [{ caseId: 7, name: '林宅', clientName: '', clientSentAt: null, crews: [] }],
  }

  it('puts problems already happening before preparation items', () => {
    const cases = [
      makeCase(7, '林宅', { delayRisks: [{ kind: 'unreported', assignmentId: 3, trade: '水電', endsOn: '2026-12-18' }], warrantyCheckinDue: 1, billingReady: 1, pendingCrewClaims: 1 }),
    ]
    const keys = todayTasks(cases, [{ ...payable(15000), expectedPayOn: '2026-12-19', dueOn: '2026-12-19' }], '2026-12-19', [notice]).map((task) => task.key)
    expect(keys).toEqual(['delayRisk', 'payables', 'billing', 'crewClaims', 'stopNotice-5', 'warrantyCheckin'])
  })

  it('lists a payable due today', () => {
    expect(todayTasks([], [{ ...payable(15000), expectedPayOn: '2026-12-19', dueOn: '2026-12-19' }], '2026-12-19')).toEqual([
      { key: 'payables', label: '該付 阿明 NT$ 15,000（今天到期）', detail: '林宅・水電', to: '/money#payables' },
    ])
  })

  it('defines the order once with happening problems first and preparation last', () => {
    expect(todayTaskOrder.slice(0, 9)).toEqual(['crewIssuesWaiting', 'crewChangeDrafts', 'crewResults', 'crewReschedules', 'standInAnswers', 'crewDatesUntold', 'crewFixes', 'delayRisk', 'payables'])
    expect(todayTaskOrder.slice(9, 16)).toEqual(['overduePayments', 'transferReports', 'billing', 'todos', 'clientLate', 'overpayments', 'overdueDeposits'])
    expect(todayTaskOrder.slice(16, 22)).toEqual(['crewIssues', 'drawingUpdates', 'crewReadiness', 'selectionsToOrder', 'workOrders', 'addedWork'])
    expect(todayTaskOrder.slice(22, 30)).toEqual(['crewWeek', 'quoteCredit', 'unsentShares', 'remind', 'drawings', 'selectionsToRedo', 'selectionsToPrice', 'changeDrafts'])
    expect(todayTaskOrder.slice(-14)).toEqual(['stopNotice', 'resume', 'lateFinish', 'punch', 'warrantyCheckin', 'crewInsurance', 'keysToCollect', 'weeklyReport', 'feedback', 'invoiceReady', 'permit', 'samplesDue', 'depositDates', 'changeTotal'])
  })
})

describe('todayTasks crew site issues', () => {
  it('puts a crew that stopped to wait first and other reports after money already late', () => {
    const cases = [makeCase(7, '林宅', { openCrewIssues: 3, waitingCrewIssues: 1, billingReady: 1, delayRisks: [{ kind: 'unreported', assignmentId: 3, trade: '水電', endsOn: '2026-12-18' }] })]
    const tasks = todayTasks(cases, [], '2026-12-19')
    expect(tasks.map((task) => task.key)).toEqual(['crewIssuesWaiting', 'delayRisk', 'billing', 'crewIssues'])
    expect(tasks[0]).toMatchObject({ label: '師傅停下來等你回覆 1 件', detail: '林宅', to: '/cases/7?tab=schedule#crew-issues' })
    expect(tasks[3]).toMatchObject({ label: '師傅回報現場問題 2 件', to: '/cases/7?tab=schedule#crew-issues' })
  })

  it('keeps one row when several cases have a waiting crew', () => {
    const cases = [makeCase(7, '林宅', { openCrewIssues: 1, waitingCrewIssues: 1 }), makeCase(8, '陳宅', { openCrewIssues: 1, waitingCrewIssues: 1 })]
    expect(todayTasks(cases, [], '2026-12-19')).toEqual([expect.objectContaining({ key: 'crewIssuesWaiting' })])
  })
})

describe('todayTasks unfinished next steps', () => {
  it('keeps one row per kind and links one case straight to the document', () => {
    const summary = { crewChangeDrafts: [21], crewResultsToTell: [22], changeDrafts: [23], selectionsToRedo: 2, selectionsToPrice: 1, confirmedQuoteTotal: 500000, unsentShares: 3 }
    expect(todayTasks([makeCase(7, '林宅', summary)], [], '2026-12-19')).toEqual([
      { key: 'crewChangeDrafts', label: '草稿還沒傳給業主，師傅停工中 1 張', detail: '林宅', to: '/change-orders/21' },
      { key: 'crewResults', label: '業主已回覆，還沒告訴師傅 1 件', detail: '林宅', to: '/change-orders/22' },
      { key: 'unsentShares', label: '連結做好了，還沒傳給業主 3 份', detail: '林宅', to: '/cases/7#waiting-client' },
      { key: 'selectionsToRedo', label: '業主都不喜歡，要補新選項 2 項', detail: '林宅', to: '/cases/7?tab=selections' },
      { key: 'selectionsToPrice', label: '業主選的有價差，還沒開變更單 1 項', detail: '林宅', to: '/cases/7?tab=selections#selection-prices' },
      { key: 'changeDrafts', label: '變更單草稿還沒傳給業主 1 張', detail: '林宅', to: '/change-orders/23' },
    ])
  })

  it('leads to the quote that cannot be signed since the design fee credit changed', () => {
    const [task, ...others] = todayTasks([makeCase(7, '林宅', { outdatedCreditQuotes: [31], clientTodos: 1 })], [], '2026-12-19')
    expect(others).toEqual([])
    expect(task).toEqual({ key: 'quoteCredit', label: '設計費折抵變了，報價要更新才能簽 1 份', detail: '林宅', to: '/quotes/31?case=7' })
    expect(todayTasks([makeCase(7, '林宅', { outdatedCreditQuotes: [31] }), makeCase(8, '陳宅', { outdatedCreditQuotes: [32] })], [], '2026-12-19')).toEqual([
      expect.objectContaining({ key: 'quoteCredit', detail: '林宅、陳宅' }),
    ])
  })

  it('opens the list when one case has several drafts', () => {
    const [stopped, others] = todayTasks([makeCase(7, '林宅', { crewChangeDrafts: [21, 22], changeDrafts: [23, 24] })], [], '2026-12-19')
    expect(stopped.to).toBe('/cases/7?tab=schedule#crew-issues')
    expect(others.to).toBe('/cases/7?tab=changes')
    expect(todayTasks([makeCase(7, '林宅', { changeDrafts: [23] }), makeCase(8, '陳宅', { changeDrafts: [30] })], [], '2026-12-19')).toEqual([
      { key: 'changeDrafts', label: '變更單草稿還沒傳給業主 2 張', detail: '林宅、陳宅' },
    ])
  })
})

describe('todayTasks overpayments', () => {
  it('links one overpaid case straight to its refund card, archived or not', () => {
    expect(todayTasks([], [], '2026-12-20', [], [{ caseId: 7, caseName: '林宅', amount: 109998, archived: true }])).toEqual([
      { key: 'overpayments', label: '溢收待退 1 案', detail: '林宅・共 NT$ 109,998', to: '/cases/7/settlement#client-refunds' },
    ])
  })

  it('groups several overpaid cases into the 收支 page list after billing', () => {
    const tasks = todayTasks([makeCase(1, '張宅', { billingReady: 1 })], [], '2026-12-20', [], [
      { caseId: 7, caseName: '林宅', amount: 4000 },
      { caseId: 8, caseName: '陳宅', amount: 6000 },
    ])
    expect(tasks.map((task) => task.key)).toEqual(['billing', 'overpayments'])
    expect(tasks[1]).toEqual({ key: 'overpayments', label: '溢收待退 2 案', detail: '林宅、陳宅・共 NT$ 10,000', to: '/money#overpayments' })
  })

  it('adds nothing when no overpayment is owed', () => {
    expect(todayTasks([], [], '2026-12-20', [], [])).toEqual([])
  })
})

describe('todayTasks quiet leads', () => {
  const stale = [
    { kind: 'intake' as const, id: 7, name: '' },
    { kind: 'case' as const, id: 7, name: '林宅' },
    { kind: 'case' as const, id: 8, name: '陳宅' },
  ]

  it('adds one row for every lead nobody touched for over seven days', () => {
    expect(todayTasks([makeCase(7, '林宅', {}), makeCase(8, '陳宅', {})], [], '2026-12-22', [], [], stale)).toEqual([
      { key: 'leads', label: '3 位洽談中的客人超過 7 天沒動', detail: '未命名的新客、林宅 等 3 位', to: '/intakes' },
    ])
  })

  it('leaves out cases already listed as a client reminder or reply', () => {
    const cases = [makeCase(7, '林宅', { clientRemindsDue: 1 }), makeCase(8, '陳宅', { openClientRequests: 1 })]
    expect(todayTasks(cases, [], '2026-12-22', [], [], stale).map((task) => [task.key, task.label])).toEqual([
      ['remind', '該提醒業主 1 案'], ['leads', '1 位洽談中的客人超過 7 天沒動'], ['clientReplies', '業主回覆待看 1 件'],
    ])
    expect(todayTasks(cases, [], '2026-12-22', [], [], stale.slice(1)).some((task) => task.key === 'leads')).toBe(false)
  })
})

describe('todayTasks design steps', () => {
  const layout = { name: '平面配置', dueOn: '2026-12-21' }

  it('names the step when only one is due and links to the schedule', () => {
    expect(todayTasks([makeCase(7, '林宅', { designStepsDue: [layout] })], [], '2026-12-22')).toEqual([
      { key: 'designSteps', label: '設計步驟到期：平面配置', detail: '12/21（一）・林宅', to: '/cases/7?tab=design-steps' },
    ])
  })

  it('keeps one row for several steps and does not repeat the case as a quiet lead', () => {
    const cases = [makeCase(7, '林宅', { designStepsDue: [layout, { name: '提案', dueOn: '2026-12-23' }] }), makeCase(8, '陳宅', { designStepsDue: [layout] })]
    expect(todayTasks(cases, [], '2026-12-22', [], [], [{ kind: 'case', id: 7, name: '林宅' }])).toEqual([
      { key: 'designSteps', label: '設計步驟到期 3 步', detail: '林宅、陳宅' },
    ])
  })
})
