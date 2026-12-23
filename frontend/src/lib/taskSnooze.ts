import type { TaskSnooze } from '../api/types.ts'
import { addDays } from './schedule.ts'
import type { TodayTask } from './todayTasks.ts'

export type SnoozeOption = { label: string; until: string; date: string }

export type SnoozedTask = { task: TodayTask; until: string }

const neverSnoozedKeys: readonly string[] = ['crewIssuesWaiting', 'crewChangeDrafts']

const tomorrowOnlyKeys: readonly string[] = ['delayRisk', 'payables', 'crewReadiness', 'crewResults', 'drawingUpdates', 'selectionsToOrder', 'overduePayments', 'transferReports', 'clientLate', 'crewRequests', 'todos']

export function snoozeFingerprint(task: TodayTask): string {
  return `${task.label}|${task.detail}`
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

export function splitSnoozed(tasks: TodayTask[], snoozes: TaskSnooze[], today: string): { visible: TodayTask[]; snoozed: SnoozedTask[] } {
  const visible: TodayTask[] = []
  const snoozed: SnoozedTask[] = []
  for (const task of tasks) {
    const fingerprint = snoozeFingerprint(task)
    const match = snoozes.find((snooze) => snooze.taskKey === task.key && snooze.fingerprint === fingerprint && snooze.until > today)
    if (match) {
      snoozed.push({ task, until: match.until })
    } else {
      visible.push(task)
    }
  }
  return { visible, snoozed }
}

export function formatSnoozeDate(until: string): string {
  const [, month, day] = until.split('-').map(Number)
  return `${month}/${day}`
}
