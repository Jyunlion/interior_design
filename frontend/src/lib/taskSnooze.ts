import type { TaskSnooze, TaskSnoozeClearInput } from '../api/types.ts'
import type { HomeItem, HomeTask } from './homeTasks.ts'
import { addDays } from './schedule.ts'
import type { TodayTask } from './todayTasks.ts'

export type SnoozeOption = { label: string; until: string; date: string }

export type SnoozeTarget = TaskSnoozeClearInput

export type SnoozedEntry = TaskSnooze & { name: string; title: string; detail: string }

const maxFingerprintLength = 500

const neverSnoozedKeys: readonly string[] = ['crewIssuesWaiting', 'crewChangeDrafts']

const tomorrowOnlyKeys: readonly string[] = ['delayRisk', 'payables', 'crewReadiness', 'crewResults', 'workOrders', 'drawingUpdates', 'selectionsToOrder', 'overduePayments', 'transferReports', 'clientLate', 'crewRequests', 'todos']

function rowTarget(task: TodayTask): SnoozeTarget {
  return { taskKey: task.key, fingerprint: `${task.label}|${task.detail}` }
}

export function itemTarget(task: TodayTask, { key, title, detail }: HomeItem): SnoozeTarget {
  const content = `${key}|${title}|${detail}`.replace(/\d+ 天/g, '天')
  return { taskKey: task.key, fingerprint: [...content].slice(0, maxFingerprintLength).join('') }
}

export function nextMonday(today: string): string {
  const [year, month, day] = today.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return addDays(today, weekday === 0 ? 8 : 8 - weekday)
}

export function snoozeOptions(task: TodayTask, today: string): SnoozeOption[] {
  if (neverSnoozedKeys.includes(task.key)) {
    return []
  }
  const tomorrowUntil = addDays(today, 1)
  const tomorrow = { label: '明天', until: tomorrowUntil, date: formatSnoozeDate(tomorrowUntil) }
  const mondayUntil = nextMonday(today)
  return tomorrowOnlyKeys.includes(task.key) ? [tomorrow] : [tomorrow, { label: '下週一', until: mondayUntil, date: formatSnoozeDate(mondayUntil) }]
}

export function splitSnoozed(tasks: HomeTask[], snoozes: TaskSnooze[], today: string): { hidden: ReadonlySet<HomeItem>; snoozed: SnoozedEntry[] } {
  const hidden = new Set<HomeItem>()
  const snoozed: SnoozedEntry[] = []
  const active = ({ taskKey, fingerprint }: SnoozeTarget) => snoozes.find((snooze) => snooze.taskKey === taskKey && snooze.fingerprint === fingerprint && snooze.until > today)
  for (const { task, items } of tasks) {
    const wholeRow = active(rowTarget(task))
    if (wholeRow) {
      items.forEach((item) => hidden.add(item))
      snoozed.push({ ...wholeRow, name: task.label, title: task.label, detail: task.detail })
      continue
    }
    for (const item of items) {
      const own = active(itemTarget(task, item))
      if (own) {
        hidden.add(item)
        snoozed.push({ ...own, name: item.name, title: item.title, detail: item.detail })
      }
    }
  }
  return { hidden, snoozed }
}

export function formatSnoozeDate(until: string): string {
  const [, month, day] = until.split('-').map(Number)
  return `${month}/${day}`
}
