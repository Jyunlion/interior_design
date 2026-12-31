import type { ArchivedReply, BorrowedDue, Case, OpenOverpayment, Payable, StaleLead, StopNotice, Todo } from '../api/types.ts'
import { archivedRepliesTask, replyCount } from './archivedReplies.ts'
import { clientTodosWaiting } from './attention.ts'
import { comingMonday } from './crewWeek.ts'
import { caseCount, caseKinds, dueDay, siteDay, urgentKinds } from './caseUrgency.ts'
import { comesFirst, compareRank } from './taskRank.ts'
import { daysWaitingSince } from './clientReminders.ts'
import { waitedDays } from './waitingSince.ts'
import { dueTodosTask, overpaymentsTask, payablesTask, samplesTask, taskGroup, todayTasks, type TodayTask } from './todayTasks.ts'
import type { TaskGroup } from './taskOrder.ts'
import { focusReason } from './caseFocus.ts'

export type HomePlace = 'now' | 'client' | 'reply' | 'send' | 'prepare' | 'other'

export const taskPlaces: Record<TaskGroup, HomePlace> = {
  crewIssuesWaiting: 'now',
  crewChangeDrafts: 'now',
  crewResults: 'now',
  crewReschedules: 'now',
  standInAnswers: 'now',
  crewDatesUntold: 'prepare',
  crewFixes: 'prepare',
  clientReplies: 'now',
  defectReports: 'now',
  archivedReplies: 'now',
  workOrders: 'now',
  crewIssues: 'now',
  selectionsToRedo: 'now',
  payables: 'now',
  overduePayments: 'now',
  transferReports: 'now',
  billing: 'now',
  todos: 'now',
  clientLate: 'now',
  overdueDeposits: 'now',
  remind: 'client',
  drawings: 'client',
  clientItems: 'client',
  crewRequests: 'reply',
  crewClaims: 'reply',
  crewPrices: 'reply',
  crewDone: 'reply',
  crewPayUnset: 'reply',
  repairs: 'reply',
  delayRisk: 'prepare',
  crewReadiness: 'prepare',
  drawingUpdates: 'prepare',
  selectionsToOrder: 'prepare',
  materialOrders: 'prepare',
  crewReports: 'prepare',
  addedWork: 'prepare',
  crewWeek: 'prepare',
  selectionsToPrice: 'send',
  changeDrafts: 'send',
  changeTotal: 'send',
  quoteCredit: 'send',
  unsentShares: 'send',
  designSteps: 'send',
  weeklyReport: 'send',
  changeShifts: 'prepare',
  noticeOutdated: 'prepare',
  profitDrop: 'other',
  unpaidLabor: 'other',
  overpayments: 'other',
  leads: 'other',
  stopNotice: 'other',
  resume: 'other',
  lateFinish: 'other',
  punch: 'other',
  warrantyCheckin: 'other',
  crewInsurance: 'other',
  keysToCollect: 'other',
  feedback: 'other',
  invoiceReady: 'other',
  permit: 'other',
  depositDates: 'other',
  samplesDue: 'other',
}

type LaterPlace = Exclude<HomePlace, 'now'>

export const otherGroup: HomeGroup = { place: 'other', title: '其他提醒', count: 0, tasks: [] }

const laterPlaces: { place: LaterPlace; title: string }[] = [
  { place: 'client', title: '等業主回覆' },
  { place: 'reply', title: '等你回覆' },
  { place: 'send', title: '要傳給業主' },
  { place: 'prepare', title: '進場前要備好' },
  otherGroup,
]

export type HomeItem = { key: string; name: string; caseId?: number; title: string; detail: string; to: string; count: number; dueOn?: string; siteDay?: string; waitingDays?: number }

export type HomeTask = { task: TodayTask; group: TaskGroup; place: HomePlace; unit: '案' | '筆' | '項' | '家'; items: HomeItem[] }

export type HomeGroup = { place: LaterPlace; title: string; count: number; tasks: HomeTask[] }

export type HomeSources = { cases: Case[]; payables?: Payable[]; notices?: StopNotice[]; overpayments?: OpenOverpayment[]; leads?: StaleLead[]; todos?: Todo[]; weekCrews?: string[]; samples?: BorrowedDue[]; archivedReplies?: ArchivedReply[] }

function itemOf(task: TodayTask, extra: Pick<HomeItem, 'key'> & Partial<HomeItem>, caseName = ''): HomeItem {
  const title = extra.title ?? task.label
  return { name: caseName && !title.includes(caseName) ? `${title}（${caseName}）` : title, title, detail: task.detail, to: task.to ?? '/', count: 1, ...extra }
}

function placed(task: TodayTask, group: TaskGroup, unit: HomeTask['unit'], items: HomeItem[], today: string): HomeTask {
  const sorted = [...items].sort((a, b) => compareRank({ ...a, group }, { ...b, group }, today))
  return { task, group, place: comesFirst({ ...sorted[0], group }, today) ? 'now' : taskPlaces[group], unit, items: sorted }
}

function byRank(tasks: HomeTask[], today: string): HomeTask[] {
  return tasks.sort((a, b) => compareRank({ ...a.items[0], group: a.group }, { ...b.items[0], group: b.group }, today))
}

const payableKey = ({ expenseId }: Payable) => `payable-${expenseId}`
const todoKey = ({ id }: Todo) => `todo-${id}`
const samplesKey = ({ vendor }: BorrowedDue) => `samples-${vendor}`
const archivedReplyKey = ({ caseId }: ArchivedReply) => `archivedReplies-${caseId}`
const overpaymentKey = ({ caseId }: OpenOverpayment) => `overpayment-${caseId}`

function homeTask(task: TodayTask, sources: HomeSources, tasksOfCase: Map<Case, TodayTask[]>, today: string): HomeTask {
  const group = taskGroup(task.key)
  const { payables = [], overpayments = [], notices = [], todos = [], samples = [], archivedReplies = [] } = sources
  const listed = (unit: HomeTask['unit'], items: HomeItem[]) => placed(task, group, unit, items, today)
  switch (group) {
    case 'payables':
      return listed('筆', payables.map((p) => itemOf(payablesTask([p], today), { key: payableKey(p), caseId: p.caseId, dueOn: p.dueOn }, p.caseName)))
    case 'todos':
      return listed('項', todos.map((todo) => itemOf(dueTodosTask([todo], today), { key: todoKey(todo), caseId: todo.caseId, dueOn: todo.dueOn }, todo.caseName)))
    case 'samplesDue':
      return listed('家', samples.map((due) => itemOf(samplesTask([due], today), { key: samplesKey(due), dueOn: due.returnOn < today ? today : due.returnOn })))
    case 'archivedReplies':
      return listed('案', archivedReplies.map((reply) => itemOf(archivedRepliesTask([reply]), { key: archivedReplyKey(reply), caseId: reply.caseId, count: replyCount(reply), waitingDays: Math.max(0, daysWaitingSince(reply.since, today)) }, reply.caseName)))
    case 'overpayments':
      return listed('案', overpayments.map((open) => itemOf(overpaymentsTask([open]), { key: overpaymentKey(open), caseId: open.caseId }, open.caseName)))
    case 'stopNotice':
      return listed('案', [itemOf(task, { key: task.key, dueOn: notices.find(({ id }) => task.key === `stopNotice-${id}`)?.startsOn })])
    case 'crewWeek':
      return listed('案', [itemOf(task, { key: task.key, dueOn: comingMonday(today) })])
    case 'leads':
    case 'resume':
      return listed('案', [itemOf(task, { key: task.key })])
    default:
      return listed('案', [...tasksOfCase].flatMap(([c, own]) =>
        own.filter(({ key }) => key === task.key).map((single) => {
          const title = group === 'remind' ? focusReason(c, 'remind', today) : single.label
          const detail = group === 'remind' ? c.name : single.detail
          return itemOf(single, { key: `${group}-${c.id}`, caseId: c.id, title, detail, count: caseCount(group, c, today), dueOn: dueDay(group, c, today), siteDay: siteDay(group, c, today), waitingDays: waitedDays(c.summary, group, today) }, c.name)
        }),
      ))
  }
}

export function homeTasks(sources: HomeSources, today: string): HomeTask[] {
  const { cases, payables = [], notices = [], overpayments = [], leads = [], todos = [], weekCrews = [], samples = [], archivedReplies = [] } = sources
  const tasksOfCase = new Map(cases.map((c) => [c, todayTasks([c], [], today, notices)]))
  return byRank(todayTasks(cases, payables, today, notices, overpayments, leads, todos, weekCrews, samples, archivedReplies).map((task) => homeTask(task, sources, tasksOfCase, today)), today)
}

function taskOfItems({ task, group }: HomeTask, items: HomeItem[], { cases, payables = [], overpayments = [], todos = [], samples = [], archivedReplies = [] }: HomeSources, today: string): TodayTask {
  const keys = new Set(items.map(({ key }) => key))
  switch (group) {
    case 'payables':
      return payablesTask(payables.filter((p) => keys.has(payableKey(p))), today)
    case 'todos':
      return dueTodosTask(todos.filter((todo) => keys.has(todoKey(todo))), today)
    case 'samplesDue':
      return samplesTask(samples.filter((due) => keys.has(samplesKey(due))), today)
    case 'archivedReplies':
      return archivedRepliesTask(archivedReplies.filter((reply) => keys.has(archivedReplyKey(reply))))
    case 'overpayments':
      return overpaymentsTask(overpayments.filter((open) => keys.has(overpaymentKey(open))))
    default: {
      const caseIds = new Set(items.map(({ caseId }) => caseId))
      return todayTasks(cases.filter(({ id }) => caseIds.has(id)), [], today).find(({ key }) => key === task.key) ?? task
    }
  }
}

export function keepItems(tasks: HomeTask[], keeps: (home: HomeTask, item: HomeItem) => boolean, sources: HomeSources, today: string): HomeTask[] {
  const kept = tasks.flatMap((home) => {
    const items = home.items.filter((item) => keeps(home, item))
    if (items.length === home.items.length) {
      return [home]
    }
    return items.length === 0 ? [] : [placed(taskOfItems(home, items, sources, today), home.group, home.unit, items, today)]
  })
  return byRank(kept, today)
}

const ownCount = /^(.*?)[ ：]\d+ ([件筆期項份張位組處步個案])(?!）)/
const caseTotal = / \d+ 案$/

export function totalTitle({ task, unit, items }: Pick<HomeTask, 'task' | 'unit' | 'items'>): string | undefined {
  const [, what, counted] = (unit === '案' && items.length > 1 && items[0].title.match(ownCount)) || []
  if (!counted) {
    return undefined
  }
  return caseTotal.test(task.label) && counted !== '案' ? `${what} ${items.reduce((sum, { count }) => sum + count, 0)} ${counted}` : task.label.replace(caseTotal, '')
}

export function urgentTasks(tasks: HomeTask[]): HomeTask[] {
  return tasks.filter(({ place }) => place === 'now')
}

export function laterGroups(tasks: HomeTask[], cases: Case[], alsoShown: HomePlace[] = []): HomeGroup[] {
  return laterPlaces
    .map(({ place, title }) => {
      const own = tasks.filter((task) => task.place === place)
      const count = place === 'client' ? cases.reduce((sum, c) => sum + clientTodosWaiting(c.summary), 0) : own.flatMap(({ items }) => items).reduce((sum, item) => sum + item.count, 0)
      return { place, title, count, tasks: own }
    })
    .filter(({ place, tasks: own }) => own.length > 0 || alsoShown.includes(place))
}

export type CaseCounts = { urgent: number; waiting: number; later: number }

export function caseCounts(c: Case, today: string): CaseCounts {
  const urgent = urgentKinds(c, today)
  return {
    urgent: urgent.length,
    waiting: clientTodosWaiting(c.summary),
    later: caseKinds(c, today).filter((group) => !urgent.includes(group) && taskPlaces[group] !== 'client').length,
  }
}
