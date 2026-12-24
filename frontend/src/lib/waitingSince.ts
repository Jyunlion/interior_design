import type { CaseSummary } from '../api/types.ts'
import { daysWaitingSince } from './clientReminders.ts'
import type { TaskGroup } from './todayTasks.ts'

export const longWaitDays = 7

export function waitedDays({ waitingSince }: Pick<CaseSummary, 'waitingSince'>, group: TaskGroup | undefined, today: string): number | undefined {
  const since = group && waitingSince?.[group]
  return since ? Math.max(0, daysWaitingSince(since, today)) : undefined
}

export function waitedText(days: number | undefined, several: boolean): string {
  return days ? `${several ? '最久' : ''}等了 ${days} 天` : ''
}
