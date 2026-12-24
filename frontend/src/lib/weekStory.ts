import type { WeeklyReport, WeeklyReportPhoto } from '../api/types.ts'
import { addDays, formatDay, taipeiDay } from './schedule.ts'

const freshDays = 10

type Week = Pick<WeeklyReport, 'weekNo' | 'from' | 'to'>

export function shortDay(day: string): string {
  return day.split('-').slice(1).map(Number).join('/')
}

export function weekHeading({ weekNo, from, to }: Week): { week: string; days: string } {
  return { week: weekNo ? `第 ${weekNo} 週` : '本週', days: from === to ? shortDay(from) : `${shortDay(from)}～${shortDay(to)}` }
}

export function weekName(week: Week): string {
  return week.weekNo ? `第 ${week.weekNo} 週` : weekHeading(week).days
}

export function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export function isFresh({ to }: Week, today: string): boolean {
  return addDays(to, freshDays) >= today
}

export function storyPhotoLabel({ takenOn, caption }: WeeklyReportPhoto): string {
  return [formatDay(takenOn), caption].filter(Boolean).join(' ')
}

export function openedText({ openedAt }: WeeklyReport): string {
  return openedAt ? `業主 ${formatDay(taipeiDay(openedAt))}看過` : '業主還沒打開'
}
