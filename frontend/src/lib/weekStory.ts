import type { WeeklyReport, WeeklyReportPhoto } from '../api/types.ts'
import { monthDay, taipeiDay, formatDay, addDays } from './dateText.ts'

const freshDays = 10

type Week = Pick<WeeklyReport, 'weekNo' | 'from' | 'to'>

export function weekHeading({ weekNo, from, to }: Week): { week: string; days: string } {
  return { week: weekNo ? `第 ${weekNo} 週` : '本週', days: from === to ? monthDay(from) : `${monthDay(from)}～${monthDay(to)}` }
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

type Visit = { trade: string; startsOn: string }

const entryLine = /^(\S+（.）) (.+?)進場(.*)$/
const goingLine = /^(.+)繼續做$/

function laterEntry(trade: string, schedule: Visit[], after: string): string | undefined {
  return schedule
    .filter((visit) => visit.trade === trade && visit.startsOn > after)
    .map(({ startsOn }) => startsOn)
    .sort()[0]
}

export function comingNow({ coming, to }: Pick<WeeklyReport, 'coming' | 'to'>, schedule: Visit[]): string {
  return linesOf(coming)
    .flatMap((line) => {
      const [, day = '', trade = '', work = ''] = entryLine.exec(line) ?? []
      if (trade && !schedule.some((visit) => visit.trade === trade && formatDay(visit.startsOn) === day)) {
        const moved = laterEntry(trade, schedule, to)
        return [moved ? `${formatDay(moved)} ${trade}進場${work}（原訂 ${day}）` : line]
      }
      const going = goingLine.exec(line)?.[1].split('、') ?? []
      const moved = going.flatMap((name) => {
        const startsOn = schedule.some((visit) => visit.trade === name && visit.startsOn <= to) ? undefined : laterEntry(name, schedule, to)
        return startsOn ? [{ name, startsOn }] : []
      })
      if (moved.length === 0) {
        return [line]
      }
      const still = going.filter((name) => !moved.some((other) => other.name === name))
      return [...(still.length > 0 ? [`${still.join('、')}繼續做`] : []), ...moved.map(({ name, startsOn }) => `${name}改到 ${formatDay(startsOn)}再來`)]
    })
    .join('\n')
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
