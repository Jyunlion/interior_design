import { describe, expect, it } from 'vitest'
import type { Case, CaseClientTodo, CrewClaim, CrewRequest, Todo } from '../api/types.ts'
import { clientTodoAlerts, crewClaimAlerts, crewRequestAlerts, dueTodoAlerts, mergeCaseAlerts } from './caseAlertSources.ts'
import { caseSummaryAlerts } from './caseSummaryAlerts.ts'
import { alertTiming, sortCaseAlerts, splitCaseAlerts, type CaseAlert } from './caseAlerts.ts'

const today = '2026-12-15'

function alert(key: string, extra: Partial<CaseAlert> = {}): CaseAlert {
  return { key, title: key, opens: { to: '/' }, ...extra }
}

const keys = (alerts: CaseAlert[]) => alerts.map(({ key }) => key)

function clientTodo(kind: CaseClientTodo['kind'], targetId: number, extra: Partial<CaseClientTodo> = {}): CaseClientTodo {
  return { kind, targetId, title: `文件 ${targetId}`, overdue: false, waitingDays: 0, ...extra }
}

describe('sortCaseAlerts', () => {
  it('puts the designer to-dos that are due before answers that have waited long, as home does', () => {
    const alerts = [alert('reply', { like: 'clientReplies', waitingDays: 30 }), alert('todo-tomorrow', { like: 'todos', dueOn: '2026-12-16' }), alert('todo-today', { like: 'todos', dueOn: today }), alert('todo-late', { like: 'todos', overdue: true, dueOn: '2026-12-01' }), alert('standstill', { like: 'crewIssuesWaiting' })]
    expect(keys(sortCaseAlerts(alerts, today))).toEqual(['standstill', 'todo-late', 'todo-today', 'reply', 'todo-tomorrow'])
  })

  it('puts a standstill, a visit about to stall and people on site first, then what is late or due by tomorrow, then money, then the rest by date', () => {
    const alerts = [
      alert('undated'),
      alert('next-week', { dueOn: '2026-12-22' }),
      alert('today', { dueOn: today }),
      alert('tomorrow', { dueOn: '2026-12-16' }),
      alert('late', { dueOn: '2026-12-14' }),
      alert('later-late', { dueOn: '2026-12-01' }),
      alert('overdue-money', { like: 'overduePayments', overdue: true, dueOn: '2026-11-01' }),
      alert('money', { like: 'billing' }),
      alert('on-site', { siteDay: '2026-12-10' }),
      alert('enters-in-two-days', { siteDay: '2026-12-17' }),
      alert('standstill', { like: 'crewIssuesWaiting' }),
    ]
    expect(keys(sortCaseAlerts(alerts, today))).toEqual(['standstill', 'enters-in-two-days', 'on-site', 'later-late', 'late', 'today', 'tomorrow', 'overdue-money', 'money', 'next-week', 'undated'])
  })

  it('puts a crew waiting to know its pay above everything that is only late', () => {
    const late = Array.from({ length: 6 }, (_, index) => alert(`late-${index}`, { dueOn: '2026-12-01' }))
    const { shown } = splitCaseAlerts([...late, alert('money', { like: 'payables', overdue: true }), alert('pay', { like: 'workOrders' }), alert('on-site', { like: 'crewReadiness', siteDay: '2026-12-10' })], [], today)
    expect(keys(shown).slice(0, 2)).toEqual(['pay', 'on-site'])
  })

  it('breaks ties the way the home page orders the same kinds', () => {
    const same = { dueOn: '2026-12-20' }
    const alerts = [alert('unknown', same), alert('requests', { ...same, like: 'crewRequests' }), alert('remind', { ...same, like: 'remind' })]
    expect(keys(sortCaseAlerts(alerts, today))).toEqual(['remind', 'requests', 'unknown'])
  })
})

describe('splitCaseAlerts', () => {
  const dated = (day: number) => alert(`d${day}`, { dueOn: `2026-12-${day}` })

  it('shows the three most urgent and folds the rest, losing none', () => {
    const { shown, folded, all, foldedUrgent } = splitCaseAlerts([dated(25), dated(21), dated(24), dated(22), dated(23), dated(27), dated(26)], [], today)
    expect(keys(shown)).toEqual(['d21', 'd22', 'd23'])
    expect(keys(folded)).toEqual(['d24', 'd25', 'd26', 'd27'])
    expect(all).toHaveLength(7)
    expect(foldedUrgent).toBe(0)
  })

  it('never shows more than three, and says how many of the folded ones cannot wait', () => {
    const urgent = ['crewIssuesWaiting', 'crewResults', 'workOrders', 'defectReports', 'crewIssues'] as const
    const { shown, folded, foldedUrgent } = splitCaseAlerts([dated(28), ...urgent.map((like) => alert(like, { like }))], urgent, today)
    expect([shown.length, folded.length, foldedUrgent]).toEqual([3, 3, 2])
    expect(splitCaseAlerts([21, 22, 23].map(dated), [], today).folded).toEqual([])
  })
})

describe('how many of the folded rows come first', () => {
  const replies = ['a', 'b', 'c', 'd'].map((key) => alert(key, { like: 'clientReplies' }))

  it('counts a kind once, and not at all when one of its rows is already shown', () => {
    expect(splitCaseAlerts([...replies, alert('billing', { like: 'billing' })], ['clientReplies', 'billing'], today).foldedUrgent).toBe(1)
  })

  it('leaves out rows whose kind does not come first, however they are sorted', () => {
    expect(splitCaseAlerts([...replies, alert('claims', { like: 'crewClaims' }), alert('settlement', { like: 'billing' })], ['clientReplies'], today).foldedUrgent).toBe(0)
  })

  it('takes a late document for the client deadline that home counts', () => {
    expect(splitCaseAlerts([...replies, alert('late', { like: 'remind', overdue: true }), alert('waiting', { like: 'remind' })], ['clientReplies', 'clientLate'], today).foldedUrgent).toBe(1)
  })
})

describe('case alert sources', () => {
  it('adds up what the client owes in one row and leads with the overdue part', () => {
    const [row, ...others] = clientTodoAlerts([
      clientTodo('payment', 1, { amount: 50000, dueOn: '2026-12-29' }),
      clientTodo('design_fee', 2, { amount: 20000, dueOn: '2026-12-10', overdue: true }),
      clientTodo('advance', 3, { amount: 3000, dueOn: '2026-12-12', overdue: true }),
      clientTodo('payment', 4, { amount: 9000, dueOn: '2026-12-01', overdue: true, transferReported: true }),
    ])
    expect(others).toEqual([])
    expect(row).toMatchObject({ key: 'overduePayments', title: '請款逾期未付 2 筆', amount: 23000, note: '2 筆業主還沒開連結・另有 1 筆 NT$ 50,000 還沒到期', like: 'overduePayments' })
    expect(alertTiming(row, today)).toBe('逾期 5 天')
    expect(alertTiming(alert('later', { dueOn: '2026-12-29' }), today)).toBe('12/29（二）前')
    expect(alertTiming(alert('undated'), today)).toBe('')
  })

  it('keeps the overdue count from the case when the client list has no overdue payment', () => {
    const c = { id: 1, needsPermit: false, warranty: null, summary: { overduePaymentsCount: 2 } } as Case
    expect(keys(mergeCaseAlerts(caseSummaryAlerts(c), {}))).toEqual(['overduePayments'])
    const [row] = mergeCaseAlerts(caseSummaryAlerts(c), { 'waiting-client': clientTodoAlerts([clientTodo('payment', 1, { amount: 5, dueOn: '2026-12-01', overdue: true })]) })
    expect(row.amount).toBe(5)
    expect(row.note).toBe('業主還沒開連結')
  })

  it('lists every design step that is due with its own date', () => {
    const c = { id: 1, needsPermit: false, warranty: null, summary: { overduePaymentsCount: 0, designStepsDue: [{ name: '平面配置', dueOn: '2026-12-14' }, { name: '修改', dueOn: '2026-12-16' }] } } as Case
    expect(caseSummaryAlerts(c).map((row) => [row.title, alertTiming(row, today)])).toEqual([['設計時程：平面配置', '逾期 1 天'], ['設計時程：修改', '明天']])
  })

  it('puts the selections to order in one row dated by the latest day to order', () => {
    const due = (orderBy: string) =>
      ({ id: 7, needsPermit: false, warranty: null, summary: { overduePaymentsCount: 0, selectionsToOrder: [{ name: '客浴 地磚', trade: '泥作', crewStartsOn: '2026-12-25', orderBy }, { name: '門檻', trade: '泥作', crewStartsOn: '2026-12-25', orderBy: '' }] } }) as unknown as Case
    const [dated] = caseSummaryAlerts(due('2026-12-01'))
    expect(dated).toMatchObject({ key: 'selectionsToOrder', title: '選材該下訂 2 項', dueOn: '2026-12-01', opens: { to: '/cases/7?tab=selections#selections-to-order' } })
    expect(alertTiming(caseSummaryAlerts(due(''))[0], today)).toBe('泥作 12/25（五）進場')
  })

  it('names the document, its deadline or how long it has waited', () => {
    const [quote, proposal, unsent, task] = clientTodoAlerts([
      clientTodo('quote', 1, { dueOn: '2026-12-10', overdue: true, waitingDays: 40 }),
      clientTodo('proposal', 2, { waitingDays: 42 }),
      clientTodo('drawing', 3, { unsent: true }),
      clientTodo('task', 4, { title: '挑磁磚', dueOn: '2026-12-16' }),
    ])
    expect([quote.title, alertTiming(quote, today)]).toEqual(['等業主確認報價', '已過期'])
    expect([proposal.title, alertTiming(proposal, today)]).toEqual(['等業主看設計提案、選方案', '已等 42 天'])
    expect([unsent.title, unsent.note]).toEqual(['連結還沒傳給業主', '文件 3'])
    expect([task.title, alertTiming(task, today)]).toEqual(['等業主：挑磁磚', '明天'])
  })

  it('keeps waiting on the client for a sent list that was edited, and says the edit was not sent', () => {
    const alerts = clientTodoAlerts([clientTodo('needs', 7, { edited: true, waitingDays: 3 }), clientTodo('outlets', 7, { edited: true, unsent: true })])
    expect(alerts.map(({ title }) => title)).toEqual(['等業主確認需求清單', '業主確認過，之後的修改還沒傳'])
    expect(alerts[0].note).toBe('文件 7・有修改還沒傳')
    expect(alerts[0].line?.total).toBe(1)
  })

  it('lists the designer todos due within a week, leaving the ones handed to the client to the client rows', () => {
    const todo = (id: number, extra: Partial<Todo>) => ({ id, title: `事 ${id}`, dueOn: '', forClient: false, doneAt: null, ...extra }) as Todo
    const todos = [todo(1, { dueOn: '2026-12-22' }), todo(2, { dueOn: '2026-12-23' }), todo(3, {}), todo(4, { dueOn: today, forClient: true }), todo(5, { dueOn: today, doneAt: '2026-12-15' })]
    expect(keys(dueTodoAlerts(todos, today))).toEqual(['todo-1'])
  })

  it('lists each open crew request by the day it is needed and sums the claims waiting', () => {
    const requests = [{ id: 1, status: 'open', item: '矽利康', quantity: '2 支', neededOn: '2026-12-18', trade: '泥作', requester: '阿土' }, { id: 2, status: 'handled' }] as CrewRequest[]
    expect(crewRequestAlerts(requests)).toMatchObject([{ key: 'crew-request-1', title: '矽利康（2 支）', note: '師傅要的東西・泥作 阿土', dueOn: '2026-12-18' }])
    expect(crewClaimAlerts([{ amount: 6000 }, { amount: 4000 }] as CrewClaim[])).toMatchObject([{ title: '師傅請款 2 筆', amount: 10000 }])
    expect(crewClaimAlerts([])).toEqual([])
  })

  it('keeps every reminder the top of the case page used to show', () => {
    const c = {
      id: 1, needsPermit: true, permitStage: '', acceptedAt: null, warranty: { startsOn: '2025-12-20', endsOn: '2026-12-20', daysLeft: 5, status: 'expiring' },
      summary: { confirmedQuoteTotal: 1, overduePaymentsCount: 1, pendingTransferReports: 2, overpaymentDue: 5, changeOrderWarning: true, waitingCrewIssues: 1, crewChangeDrafts: [3], crewResultsToTell: [4] },
    } as unknown as Case
    expect(keys(caseSummaryAlerts(c)).sort()).toEqual(['changeTotal', 'crewChangeDrafts', 'crewIssuesWaiting', 'crewResults', 'overduePayments', 'overpayment', 'permit', 'transfers', 'warranty'])
  })
})
