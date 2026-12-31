import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ArchivedReply, Case, CaseSummary, Payable, StaleLead, StopNotice, Todo } from '../api/types.ts'
import { caseCounts, homeTasks, keepItems, laterGroups, taskPlaces, totalTitle, urgentTasks, type HomePlace } from './homeTasks.ts'
import { addDays } from './dateText.ts'
import type { TaskGroup } from './taskOrder.ts'
import { todayTaskOrder } from './taskOrder.ts'

const today = '2026-12-22'

beforeAll(() => {
  vi.useFakeTimers({ now: new Date(`${today}T02:00:00Z`), toFake: ['Date'] })
})

afterAll(() => {
  vi.useRealTimers()
})

const quiet: CaseSummary = {
  confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false, paidTotal: 0,
  overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null,
}

function makeCase(id: number, name: string, summary: Partial<CaseSummary> = {}, extra: Partial<Case> = {}): Case {
  return { id, name, needsPermit: false, permitStage: '', acceptedAt: null, archivedAt: null, finishOn: '', warranty: null, summary: { ...quiet, ...summary }, ...extra } as Case
}

const lin = (summary: Partial<CaseSummary>, extra: Partial<Case> = {}) => makeCase(7, '林宅', summary, extra)

const visit = { trade: '水電', crewName: '阿明' }
const asked = (startsOn: string, wantsStartsOn: string, assignmentId = 3) => ({ ...visit, assignmentId, startsOn, endsOn: startsOn, wantsStartsOn })
const untold = (startsOn: string, knownStartsOn: string, assignmentId = 3) => ({ ...visit, assignmentId, startsOn, endsOn: startsOn, knownStartsOn })

type Expected = [group: TaskGroup, place: HomePlace, title: string, c: Case]

const oneCase: Expected[] = [
  ['crewIssuesWaiting', 'now', '師傅停下來等你回覆 1 件', lin({ openCrewIssues: 1, waitingCrewIssues: 1 })],
  ['crewChangeDrafts', 'now', '草稿還沒傳給業主，師傅停工中 1 張', lin({ crewChangeDrafts: [4] })],
  ['crewResults', 'now', '變更單的結果還沒告訴師傅 1 件', lin({ crewResultsToTell: [4] })],
  ['crewReschedules', 'now', '水電 阿明 要改期：12/26（六）想改到 1/4（一）', lin({ crewReschedules: [asked('2026-12-26', '2027-01-04')] })],
  ['standInAnswers', 'now', '水電 12/26（六）：阿土可以，要改到 1/4（一）', lin({ standInAnswers: [{ assignmentId: 3, trade: '水電', crewName: '阿土', startsOn: '2026-12-26', endsOn: '2026-12-26', answer: 'other_dates', answerStartsOn: '2027-01-04' }] })],
  ['crewFixes', 'now', '水電師傅說改好了，等你看過', lin({ crewFixes: [{ issueId: 5, assignmentId: 9, trade: '水電', forTrade: '木作', state: 'reported' }] })],
  ['crewFixes', 'prepare', '等水電 老陳回來改', lin({ crewFixes: [{ issueId: 5, assignmentId: 9, trade: '水電', crewName: '老陳', forTrade: '木作', state: 'waiting', sentOn: '2026-12-24' }] })],
  ['crewDatesUntold', 'prepare', '還沒告訴水電 阿明：12/25（五）改到 1/4（一）', lin({ crewDatesUntold: [untold('2027-01-04', '2026-12-25')] })],
  ['overduePayments', 'now', '請款逾期 12 天（2 筆）', lin({ overduePaymentsCount: 2, paymentOverdueDays: 12, paymentOverdueCount: 2 })],
  ['transferReports', 'now', '業主已回報匯款，等你確認 1 筆', lin({ pendingTransferReports: 1 })],
  ['transferReports', 'now', '業主已回報匯款，等你確認 1 筆', lin({ overduePaymentsCount: 1, overdueTransferReported: 1 })],
  ['billing', 'now', '可以請款 2 期', lin({ billingReady: 1, retentionDue: 1 })],
  ['clientLate', 'now', '變更單超過回覆期限 1 張', lin({ clientRemindsDue: 1, changeReplyOverdue: 1 })],
  ['overdueDeposits', 'now', '押金到期未退 1 筆', lin({ overdueDeposits: 1 })],
  ['remind', 'client', '該提醒業主 2 件', lin({ clientRemindsDue: 2 })],
  ['drawings', 'client', '圖面該提醒業主確認 1 份', lin({ clientRemindsDue: 1, drawingRemindsDue: 1 })],
  ['clientItems', 'client', '業主自備品快到期 1 項', lin({ clientItemsDue: 1 })],
  ['clientReplies', 'now', '業主回覆待看 3 件', lin({ openClientRequests: 2, appointmentRequests: 1 })],
  ['clientReplies', 'now', '業主回覆待看 3 件', lin({ needsToReview: 1, outletsToReview: 1, cabinetsToReview: 1 })],
  ['clientReplies', 'now', '業主回覆待看 2 件', lin({ listsAsked: ['cabinets'], needsToReview: 1 })],
  ['crewIssues', 'now', '師傅回報現場問題 1 件', lin({ openCrewIssues: 1 })],
  ['crewRequests', 'reply', '師傅要的東西 3 項', lin({ openCrewRequests: 3 })],
  ['crewClaims', 'reply', '師傅請款待核對 1 筆', lin({ pendingCrewClaims: 1 })],
  ['crewPrices', 'reply', '師傅報價回來了 2 份', lin({ crewPricesBack: 2, crewPricesOpenIn: 6 })],
  ['workOrders', 'now', '師傅說發包單不對 1 份', lin({ workOrdersQuestioned: [8] })],
  ['addedWork', 'prepare', '做完又追加，還沒排師傅 1 項', lin({ addedAfterDone: [{ trade: '木作', changeOrders: [2] }] })],
  ['crewPayUnset', 'reply', '師傅做完了，等你填工錢 2 位', lin({ crewPayUnset: [8, 9] })],
  ['crewDone', 'reply', '師傅完工待確認 1 項', lin({ crewDoneToConfirm: 1 })],
  ['defectReports', 'now', '業主圈了要修的地方 2 處', lin({ openDefectReports: 2 })],
  ['repairs', 'reply', '業主報修 1 項', lin({ openRepairs: 1 })],
  ['delayRisk', 'prepare', '林宅・可能延誤', lin({ delayRisks: [{ kind: 'finishSoon', finishOn: '2026-12-30', workdaysLeft: 6, unfinished: 2 }] })],
  ['crewReadiness', 'prepare', '林宅・進場前還缺東西', lin({ crewReadiness: [{ assignmentId: 3, trade: '泥作', startsOn: '2026-12-26', gaps: [{ kind: 'selections', names: ['地磚'], sent: true }] }] })],
  ['drawingUpdates', 'prepare', '施工內容改了，師傅還沒看過 1 組', lin({ unseenCrewChanges: [{ assignmentId: 3, trade: '木作', startsOn: '2026-12-26', sections: ['standards'] }] as unknown as CaseSummary['unseenCrewChanges'] })],
  ['selectionsToOrder', 'prepare', '選材該下訂：地磚', lin({ selectionsToOrder: [{ name: '地磚', trade: '泥作', crewStartsOn: '2027-01-08', orderBy: '2026-12-25' }] })],
  ['selectionsToRedo', 'now', '業主都不喜歡，要補新選項 1 項', lin({ selectionsToRedo: 1 })],
  ['selectionsToPrice', 'send', '業主選的比報價貴，還沒放進報價 1 項', lin({ selectionsToPrice: 1, selectionPrices: [{ id: 9, owed: 18000 }] })],
  ['changeDrafts', 'send', '變更單草稿還沒傳給業主 1 張', lin({ changeDrafts: [5] })],
  ['changeShifts', 'prepare', '業主同意加工期，排程還沒順延 1 張', lin({ changeOrdersToShift: [5] })],
  ['changeTotal', 'send', '追加減已超過原報價 20%', lin({ changeOrderWarning: true })],
  ['quoteCredit', 'send', '設計費折抵變了，報價要更新才能簽 1 份', lin({ outdatedCreditQuotes: [6], clientTodos: 1 })],
  ['unsentShares', 'send', '連結做好了，還沒傳給業主 1 份', lin({ unsentShares: 1 })],
  ['materialOrders', 'prepare', '材料到貨要追 1 項', lin({ materialOrdersLate: 1 })],
  ['designSteps', 'send', '設計步驟到期：施工圖', lin({ designStepsDue: [{ name: '施工圖', dueOn: '2026-12-25' }] })],
  ['crewReports', 'prepare', '師傅沒回報完工 2 組', lin({ overdueCrewReports: 2 })],
  ['profitDrop', 'other', '預估毛利剩 15%，低於目標 20%', lin({ profitDrop: { level: 'below_target', profit: 15000, revenue: 100000, targetPercent: 20 } })],
  ['unpaidLabor', 'other', '點工還沒記工資 1 位', lin({ unpaidLabor: 1, unpaidLaborAmount: 2500 })],
  ['punch', 'other', '驗收缺失 3 項', lin({ openPunchItems: 3 })],
  ['warrantyCheckin', 'other', '保固 10 天後到期：林宅', lin({ warrantyCheckinDue: 1 }, { warranty: { startsOn: '2026-01-01', endsOn: '2027-01-01', daysLeft: 10, status: 'expiring' } })],
  ['crewInsurance', 'other', '師傅意外險快到期 1 位', lin({ crewInsuranceDue: 1 })],
  ['keysToCollect', 'other', '該收回的鑰匙：王師傅的大門鑰匙', lin({ keysToCollect: [{ holder: { kind: 'crew', name: '王師傅' }, names: ['大門鑰匙'], quantity: 1 }] })],
  ['noticeOutdated', 'prepare', '日期改了，給鄰居的公告是舊的 1 份', lin({ noticeOutdated: true })],
  ['weeklyReport', 'send', '本週進度還沒傳 1 案', lin({ weeklyReport: { due: true } })],
  ['feedback', 'other', '驗收滿 7 天還沒留回饋 1 案', lin({ feedbackDue: 1 })],
  ['invoiceReady', 'other', '可以開發票了：1 筆收款已有業主發票資訊', lin({ invoiceReady: 1 })],
  ['permit', 'other', '尚未取得裝修許可', lin({ confirmedQuoteTotal: 500000 }, { needsPermit: true })],
  ['permit', 'other', '待申請竣工查驗', lin({ confirmedQuoteTotal: 500000 }, { needsPermit: true, permitStage: 'approved', acceptedAt: '2026-12-01T00:00:00Z' })],
  ['depositDates', 'other', '押金未填退還日 1 筆', lin({ depositsMissingRefundDate: 1 })],
]

const todo = (id: number, title: string, dueOn: string) => ({ id, caseId: 7, caseName: '林宅', title, dueOn, forClient: false, doneAt: null }) as Todo
const payable = (expenseId: number, payee: string, dueOn: string) => ({ expenseId, caseId: 7, caseName: '林宅', payee, trade: '水電', amount: 9000, dueOn, note: '' }) as Payable
const notice = (id: number, startsOn: string) =>
  ({ id, title: '春節停工', startsOn, endsOn: '2027-01-10', message: '', billing: [], cases: [{ caseId: 7, name: '林宅', clientName: '', clientSentAt: null, crews: [] }] }) as unknown as StopNotice
const resuming = {
  id: 4, title: '颱風停工', startsOn: '2026-12-10', endsOn: '2026-12-21', message: '', billing: [], cases: [],
  resume: { cases: [{ caseId: 7, name: '林宅', clientName: '', address: '', workHours: '', resumesOn: today, firstWeekEndsOn: '2026-12-29', crews: [{ assignmentId: 3, trade: '木作', crewName: '阿木', entersOn: today, startsOn: today, endsOn: '2026-12-26', confirmedAt: null }] }] },
} as unknown as StopNotice
const lead = { kind: 'case', id: 9, name: '陳宅', quietDays: 20, followUpOn: '' } as unknown as StaleLead

describe('every kind of reminder has a place on home', () => {
  it.each(oneCase)('%s goes to %s as %s', (group, place, title, c) => {
    const tasks = homeTasks({ cases: [c] }, today)
    expect(tasks.map((task) => [task.group, task.place, task.items[0].title])).toEqual([[group, place, title]])
    expect(tasks[0].items[0].to).toMatch(/^\/(cases\/7|schedule\/3\/stand-in|change-orders\/\d|quotes\/6|money)/)
  })

  it('late finish day, to-dos, payables, refunds, notices and leads too', () => {
    const late = lin({}, { finishOn: '2026-12-13' })
    const all = homeTasks(
      {
        cases: [late],
        payables: [payable(1, '阿明', '2026-12-20')],
        todos: [todo(1, '約管委會', today)],
        overpayments: [{ caseId: 7, caseName: '林宅', amount: 4000 }],
        notices: [notice(2, '2026-12-30'), resuming],
        leads: [lead],
        weekCrews: ['阿木', '阿水'],
      },
      today,
    )
    const places = Object.fromEntries(all.map(({ group, place }) => [group, place]))
    expect(places).toEqual({ payables: 'now', todos: 'now', lateFinish: 'now', overpayments: 'other', stopNotice: 'other', resume: 'other', leads: 'other', crewWeek: 'prepare' })
    expect(all.find(({ group }) => group === 'lateFinish')?.items[0].title).toBe('超過預計完工 9 天')
  })

  it('names the crews without next week\'s plan, first thing on Sunday', () => {
    const planOn = (day: string) => homeTasks({ cases: [], weekCrews: ['阿木', '阿水', '阿漆'] }, day)[0]
    expect(planOn('2026-12-18')).toMatchObject({ place: 'prepare', task: { label: '下週行程還有 3 位師傅沒傳', detail: '阿木、阿水 等 3 位', to: '/schedule/week' } })
    expect(planOn('2026-12-20').place).toBe('now')
  })

  it('names the vendors whose samples are due, late ones together with what is due today', () => {
    const due = [
      { vendor: '冠軍建材', count: 3, returnOn: addDays(today, -2) },
      { vendor: '森木', count: 1, returnOn: addDays(today, 2) },
    ]
    const [both] = homeTasks({ cases: [], samples: due }, today)
    expect(both).toMatchObject({ place: 'now', unit: '家', task: { label: '該還樣品 2 家', detail: '冠軍建材、森木', to: '/catalog/materials/samples' } })
    expect(both.items.map(({ title, detail, dueOn }) => [title, detail, dueOn])).toEqual([
      ['該還 冠軍建材 的樣品 3 件', '逾期 2 天', today],
      ['該還 森木 的樣品 1 件', expect.stringContaining('要還'), addDays(today, 2)],
    ])
    const [later] = keepItems([both], (_, { key }) => key === 'samples-森木', { cases: [], samples: due }, today)
    expect(later).toMatchObject({ place: 'other', task: { label: '該還 森木 的樣品 1 件' } })
  })

  it('lists what clients did in archived cases until it is answered, and opens the place that answers it', () => {
    const reply = (caseId: number, caseName: string, extra: Partial<ArchivedReply>): ArchivedReply => ({ caseId, caseName, since: `${addDays(today, -3)}T02:00:00Z`, ...extra })
    const paid = reply(7, '王宅', { transfers: 1, milestoneId: 41, repairs: 1 })
    const [one] = homeTasks({ cases: [], archivedReplies: [paid] }, today)
    expect(one).toMatchObject({ place: 'now', task: { label: '業主回報匯款 1 筆、報修 1 項', detail: '王宅（已封存）', to: '/cases/7?tab=payments#payment-41' } })
    expect(one.items[0]).toMatchObject({ name: '業主回報匯款 1 筆、報修 1 項（王宅）', waitingDays: 3, count: 2 })
    const asked = reply(8, '林宅', { since: `${addDays(today, -9)}T02:00:00Z`, requests: 1, requestKind: 'quote' })
    const leaking = reply(9, '陳宅', { repairs: 2 })
    const sources = { cases: [], archivedReplies: [paid, asked, leaking] }
    const [all] = homeTasks(sources, today)
    expect(all.items.map(({ caseId, to }) => [caseId, to])).toEqual([[8, '/cases/8?tab=quotes'], [7, '/cases/7?tab=payments#payment-41'], [9, '/cases/9?tab=punch']])
    expect(totalTitle(all)).toBe('封存的案件有業主的新動作')
    const [left] = keepItems([all], (_, { caseId }) => caseId === 9, sources, today)
    expect(left.task).toMatchObject({ label: '業主報修 2 項', detail: '陳宅（已封存）' })
  })

  it('leaves no kind without a sample here', () => {
    const covered = new Set<TaskGroup>([...oneCase.map(([group]) => group), 'payables', 'todos', 'lateFinish', 'overpayments', 'stopNotice', 'resume', 'leads', 'crewWeek', 'samplesDue', 'archivedReplies'])
    expect([...covered].sort()).toEqual([...todayTaskOrder].sort())
    expect(Object.keys(taskPlaces).sort()).toEqual([...todayTaskOrder].sort())
  })

  it('shows nothing for a case where nothing has to be done', () => {
    expect(homeTasks({ cases: [lin({ clientTodos: 2, pendingSelections: 2, quoteWaitingDays: 1 }, { needsPermit: true, permitStage: 'reviewing' })] }, today)).toEqual([])
    expect(homeTasks({ cases: [lin({}, { finishOn: '2026-12-13', acceptedAt: '2026-12-14T00:00:00Z' })] }, today)).toEqual([])
  })
})

describe('what is due by tomorrow comes first', () => {
  const place = (summary: Partial<CaseSummary>) => homeTasks({ cases: [lin(summary)] }, today)[0].place

  it.each([
    ['material asked for tomorrow', { openCrewRequests: 1, nextCrewRequest: { item: '矽利康', neededOn: '2026-12-23' } }],
    ['an order past its last day', { selectionsToOrder: [{ name: '地磚', trade: '泥作', crewStartsOn: '2026-12-30', orderBy: '2026-12-21' }] }],
    ['an order without lead time whose crew comes tomorrow', { selectionsToOrder: [{ name: '地磚', trade: '泥作', crewStartsOn: '2026-12-23', orderBy: '' }] }],
    ['a crew on site that has not seen the new version', { unseenCrewChanges: [{ assignmentId: 3, trade: '木作', startsOn: '2026-12-20', sections: ['standards'] }] as unknown as CaseSummary['unseenCrewChanges'] }],
    ['a design step due today', { designStepsDue: [{ name: '提案', dueOn: today }] }],
    ['a crew that should have reported', { delayRisks: [{ kind: 'unreported', assignmentId: 3, trade: '木作', endsOn: '2026-12-20' }] }],
    ['material that should have arrived', { materialOrdersOverdue: 1 }],
    ['a quote that expires today', { clientRemindsDue: 1, quoteExpiresInDays: 0 }],
    ['a choice the client has to make tomorrow', { clientRemindsDue: 1, selectionRemindsDue: 1, selectionDecisions: [{ location: '客浴', item: '地磚', by: '2026-12-23' }] }],
  ] as [string, Partial<CaseSummary>][])('%s', (_, summary) => {
    expect(place(summary)).toBe('now')
  })

  it('leaves what is due the day after in its group, unless work on site needs it', () => {
    expect(place({ openCrewRequests: 1, nextCrewRequest: { item: '矽利康', neededOn: '2026-12-24' } })).toBe('now')
    expect(place({ openCrewRequests: 1, nextCrewRequest: { item: '矽利康', neededOn: '2026-12-25' } })).toBe('reply')
    expect(place({ designStepsDue: [{ name: '提案', dueOn: '2026-12-24' }] })).toBe('send')
    expect(place({ clientRemindsDue: 1, quoteExpiresInDays: 2 })).toBe('client')
    expect(homeTasks({ cases: [], notices: [notice(2, '2026-12-23')] }, today)[0].place).toBe('now')
  })
})

describe('several cases with the same thing', () => {
  it('lead with the most urgent one and keep the others behind it, each going to its own place', () => {
    const cases = [
      makeCase(1, '王宅', { openCrewRequests: 1, nextCrewRequest: { item: '膠帶', neededOn: '2026-12-28' } }),
      makeCase(2, '陳宅', { openCrewRequests: 2, nextCrewRequest: { item: '矽利康', quantity: '2 支', neededOn: '2026-12-21' } }),
      makeCase(3, '張宅', { openCrewRequests: 1 }),
    ]
    const [task, ...others] = homeTasks({ cases }, today)
    expect(others).toEqual([])
    expect(task.place).toBe('now')
    expect(task.items.map(({ title, detail, to }) => [title, detail, to])).toEqual([
      ['師傅要的：矽利康（2 支），逾期 1 天（共 2 項）', '陳宅', '/cases/2#crew-requests'],
      ['師傅要的：膠帶，12/28（一）要', '王宅', '/cases/1#crew-requests'],
      ['師傅要的東西 1 項', '張宅', '/cases/3#crew-requests'],
    ])
  })

  it('names each payee and each to-do, the earliest first', () => {
    const [todos, due] = homeTasks({ cases: [], payables: [payable(1, '阿明', today), payable(2, '阿土', '2026-12-10')], todos: [todo(1, '訂燈具', today), todo(2, '約管委會', '2026-12-20')] }, today)
    expect([due.unit, ...due.items.map(({ title }) => title)]).toEqual(['筆', '該付 阿土 NT$ 9,000（已過 12 天）', '該付 阿明 NT$ 9,000（今天到期）'])
    expect(todos.items.map(({ title, to }) => [title, to])).toEqual([
      ['待辦：約管委會（逾期 2 天）', '/cases/7#case-todos'],
      ['待辦：訂燈具（今天）', '/cases/7#case-todos'],
    ])
  })
})

describe('what stops work within two days comes before what has waited long', () => {
  const old = { openClientRequests: 1, waitingSince: { clientReplies: '2026-11-10' } }
  const groups = (summary: Partial<CaseSummary>, todos: Todo[] = []) => homeTasks({ cases: [lin({ ...old, ...summary })], todos }, today).map(({ group }) => group)
  const missing = (startsOn: string) => ({ crewReadiness: [{ assignmentId: 5, trade: '泥作', startsOn, gaps: [{ kind: 'material' as const, names: ['水泥'] }] }] })

  it('a crew that wants another day outranks a client who has waited 42 days, and leads to the visit', () => {
    const tasks = homeTasks({ cases: [lin({ ...old, crewReschedules: [asked('2026-12-23', '2026-12-28')], waitingSince: { ...old.waitingSince, crewReschedules: today } })], todos: [todo(1, '約管委會', '2026-12-01')] }, today)
    expect(tasks.map(({ group }) => group)).toEqual(['crewReschedules', 'todos', 'clientReplies'])
    expect(tasks[0].items[0]).toMatchObject({ to: '/cases/7?tab=schedule#schedule-3', detail: '林宅', dueOn: '2026-12-23' })
    expect(groups({ crewReschedules: [asked('2026-12-26', '2027-01-04')] }, [todo(1, '約管委會', today)])).toEqual(['todos', 'crewReschedules', 'clientReplies'])
    expect(groups({ crewReschedules: [asked('2027-01-20', '2027-01-25')] })).toEqual(['clientReplies', 'crewReschedules'])
  })

  it('orders the requests by how soon the visit is, whichever of the two days comes first', () => {
    const cases = [makeCase(1, '林宅', { crewReschedules: [asked('2026-12-28', '2026-12-30')] }), makeCase(2, '陳宅', { crewReschedules: [asked('2026-12-31', '2027-01-05', 8), asked('2026-12-24', '2027-01-05', 9)] }), makeCase(3, '王宅', { crewReschedules: [asked('2027-01-10', '2026-12-23')] })]
    const [task] = homeTasks({ cases }, today)
    expect(task.items.map(({ caseId, title }) => [caseId, title])).toEqual([
      [3, '水電 阿明 要改期：1/10（日）想改到 12/23（三）'],
      [2, '水電 阿明 要改期：12/24（四）想改到 1/5（二）（共 2 組）'],
      [1, '水電 阿明 要改期：12/28（一）想改到 12/30（三）'],
    ])
    expect(task.items[1].to).toBe('/cases/2?tab=schedule#schedule-9')
  })

  it('missing material, a changed date nobody told and things asked for by the day after tomorrow too', () => {
    expect(groups(missing('2026-12-24'))).toEqual(['crewReadiness', 'clientReplies'])
    expect(groups(missing('2026-12-25'))).toEqual(['clientReplies', 'crewReadiness'])
    expect(groups({ crewDatesUntold: [untold('2027-01-04', '2026-12-23')] })).toEqual(['crewDatesUntold', 'clientReplies'])
    expect(groups({ openCrewRequests: 1, nextCrewRequest: { item: '矽利康', neededOn: '2026-12-24' } })).toEqual(['crewRequests', 'clientReplies'])
    expect(groups({ crewDatesUntold: [untold('2027-01-12', '2027-01-04')] })).toEqual(['clientReplies'])
  })

  it('still keeps a standstill first and what a crew on site lacks behind the answers', () => {
    expect(groups({ ...missing('2026-12-10'), openCrewIssues: 1, waitingCrewIssues: 1, crewReschedules: [asked(today, '2026-12-28')] })).toEqual(['crewIssuesWaiting', 'crewReschedules', 'clientReplies', 'crewReadiness'])
  })

  it('does not also ask to confirm a visit whose date is being changed', () => {
    const waits = { crewReadiness: [{ assignmentId: 3, trade: '水電', startsOn: '2026-12-24', gaps: [{ kind: 'crew' as const, sent: true }] }] }
    expect(groups(waits)).toEqual(['crewReadiness', 'clientReplies'])
    expect(groups({ ...waits, crewReschedules: [asked('2026-12-24', '2026-12-28')] })).toEqual(['crewReschedules', 'clientReplies'])
    expect(groups({ ...waits, crewDatesUntold: [untold('2026-12-24', '2026-12-28')] })).toEqual(['crewDatesUntold', 'clientReplies'])
  })
})

describe('the title of a row that stands for several cases', () => {
  const title = (...summaries: Partial<CaseSummary>[]) => totalTitle(homeTasks({ cases: summaries.map((summary, index) => makeCase(index + 1, `${index + 1}宅`, summary)) }, today)[0])

  it('says the total, not the count of the first case', () => {
    expect(title({ pendingCrewClaims: 1 }, { pendingCrewClaims: 10 }, { pendingCrewClaims: 10 })).toBe('師傅請款待核對 21 筆')
    expect(title({ billingReady: 1 }, { billingReady: 2, retentionDue: 1 })).toBe('可以請款 4 期')
    expect(title({ clientRemindsDue: 2 }, { clientRemindsDue: 3 })).toBe('該提醒業主 5 件')
    expect(title({ invoiceReady: 1 }, { invoiceReady: 2 })).toBe('可以開發票了：3 筆收款已有業主發票資訊')
    expect(title({ weeklyReport: { due: true } }, { weeklyReport: { due: true } })).toBe('本週進度還沒傳')
  })

  it('keeps a title that names one thing, and a row of one case', () => {
    expect(title({ pendingCrewClaims: 3 })).toBeUndefined()
    expect(title({ crewReschedules: [asked('2026-12-26', '2027-01-04')] }, { crewReschedules: [asked('2026-12-27', '2027-01-04'), asked('2026-12-28', '2027-01-04')] })).toBeUndefined()
    expect(title({ openCrewRequests: 10, nextCrewRequest: { item: '矽利康', quantity: '2 支', neededOn: today } }, { openCrewRequests: 1 })).toBeUndefined()
    expect(title({ paymentOverdueDays: 9, paymentOverdueCount: 2 }, { paymentOverdueDays: 3 })).toBeUndefined()
  })
})

describe('counts agree', () => {
  const cases = [
    makeCase(1, '王宅', { clientTodos: 12, clientRemindsDue: 3, pendingCrewClaims: 2, openPunchItems: 5, billingReady: 1 }),
    makeCase(2, '陳宅', { clientTodos: 4, outdatedCreditQuotes: [6], clientRemindsDue: 1, pendingCrewClaims: 1, changeDrafts: [8, 9] }),
    makeCase(3, '張宅', { clientTodos: 2 }),
  ]
  const tasks = homeTasks({ cases }, today)

  it('the group waiting on clients is the sum of what each card says', () => {
    const cards = cases.map((c) => caseCounts(c, today))
    expect(cards.map(({ waiting }) => waiting)).toEqual([12, 3, 2])
    expect(laterGroups(tasks, cases).find(({ place }) => place === 'client')?.count).toBe(17)
  })

  it('other groups add up the things inside, and a card counts its kinds of things', () => {
    expect(laterGroups(tasks, cases).map(({ title, count }) => [title, count])).toEqual([
      ['等業主回覆', 17],
      ['等你回覆', 3],
      ['要傳給業主', 3],
      ['其他提醒', 5],
    ])
    expect(urgentTasks(tasks).map(({ group }) => group)).toEqual(['billing'])
    expect(caseCounts(cases[0], today)).toEqual({ urgent: 1, waiting: 12, later: 2 })
    expect(caseCounts(cases[1], today)).toEqual({ urgent: 0, waiting: 3, later: 3 })
  })

  it('puts every task in exactly one place', () => {
    const placed = [...urgentTasks(tasks), ...laterGroups(tasks, cases).flatMap((group) => group.tasks)]
    expect(placed.map(({ task }) => task.key).sort()).toEqual(tasks.map(({ task }) => task.key).sort())
    expect(laterGroups([], cases)).toEqual([])
  })
})

describe('keepItems', () => {
  it('rewrites the row for the cases that are left and moves it when the urgent one is gone', () => {
    const steps = (dueOn: string) => ({ designStepsDue: [{ name: '施工圖', dueOn }] })
    const sources = { cases: [makeCase(1, '林宅', steps(today)), makeCase(2, '陳宅', steps('2026-12-25'))], payables: [payable(1, '阿明', today), payable(2, '阿德', today)] }
    const all = homeTasks(sources, today)
    const row = (tasks: ReturnType<typeof homeTasks>, group: TaskGroup) => tasks.find((task) => task.group === group)
    expect(row(all, 'designSteps')).toMatchObject({ place: 'now', task: { label: '設計步驟到期 2 步' } })
    const kept = keepItems(all, (_, { caseId, key }) => (key.startsWith('payable') ? key !== 'payable-1' : caseId !== 1), sources, today)
    expect(row(kept, 'designSteps')).toMatchObject({ place: 'send', task: { label: '設計步驟到期：施工圖' }, items: [{ caseId: 2 }] })
    expect(row(kept, 'payables')?.task.label).toContain('阿德')
    expect(keepItems(all, () => false, sources, today)).toEqual([])
  })

  it('puts a reported transfer before other money and opens the installment it belongs to', () => {
    const tasks = homeTasks({ cases: [lin({ paymentOverdueDays: 30, billingReady: 1 }), makeCase(8, '陳宅', { pendingTransferReports: 1, firstReportedMilestoneId: 21, waitingSince: { transferReports: '2026-12-20T02:00:00Z' } })] }, today)
    expect(tasks.map(({ group }) => group)).toEqual(['transferReports', 'overduePayments', 'billing'])
    expect(tasks[0]).toMatchObject({ place: 'now', items: [{ to: '/cases/8?tab=payments#payment-21', waitingDays: 2 }] })
  })

  it('puts a to-do that is due before answers that have waited long, but after a standstill', () => {
    const waiting = lin({ openClientRequests: 1, crewResultsToTell: [5], pendingTransferReports: 1, waitingSince: { clientReplies: '2026-11-20', transferReports: '2026-12-20' } })
    const groups = (dueOn: string) => homeTasks({ cases: [waiting], todos: [todo(1, '約管委會', dueOn)] }, today).map(({ group }) => group)
    expect(groups(today)).toEqual(['crewResults', 'todos', 'clientReplies', 'transferReports'])
    expect(groups('2026-12-20')).toEqual(['crewResults', 'todos', 'clientReplies', 'transferReports'])
  })

  it('puts who waited longest first within the same urgency, whatever kind of answer is missing', () => {
    const cases = [
      makeCase(1, '張宅', { openClientRequests: 1, waitingSince: { clientReplies: '2026-12-20' } }),
      makeCase(2, '王宅', { openClientRequests: 1, waitingSince: { clientReplies: '2026-12-05' } }),
      makeCase(3, '陳宅', { openCrewIssues: 1, waitingSince: { crewIssues: '2026-12-14' } }),
    ]
    const now = homeTasks({ cases }, today)
    expect(now.map(({ group }) => group)).toEqual(['clientReplies', 'crewIssues'])
    expect(now[0].items.map(({ caseId, waitingDays }) => [caseId, waitingDays])).toEqual([[2, 17], [1, 2]])
  })
})
