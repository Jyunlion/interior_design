import { daysBetween } from './todos.ts'
import { monthDay } from './dateText.ts'

export type ScheduleItem = { trade: string; startsOn: string; endsOn: string }

export type ChartBar = { left: number; width: number; label: string }

export type ChartRow = { trade: string; bars: ChartBar[] }

export type ScheduleChart = { from: string; to: string; rows: ChartRow[]; today: number | null }

function percent(value: number): number {
  return Math.round(value * 1000) / 10
}

export function scheduleChart(items: ScheduleItem[], today: string): ScheduleChart | null {
  const valid = items.filter((item) => item.startsOn && item.endsOn && item.endsOn >= item.startsOn)
  if (valid.length === 0) {
    return null
  }
  const from = valid.reduce((min, item) => (item.startsOn < min ? item.startsOn : min), valid[0].startsOn)
  const to = valid.reduce((max, item) => (item.endsOn > max ? item.endsOn : max), valid[0].endsOn)
  const span = daysBetween(from, to) + 1
  const rows: ChartRow[] = []
  const sorted = [...valid].sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  for (const item of sorted) {
    const bar = {
      left: percent(daysBetween(from, item.startsOn) / span),
      width: percent((daysBetween(item.startsOn, item.endsOn) + 1) / span),
      label: item.startsOn === item.endsOn ? monthDay(item.startsOn) : `${monthDay(item.startsOn)}～${monthDay(item.endsOn)}`,
    }
    const row = rows.find((r) => r.trade === item.trade)
    if (row) {
      row.bars.push(bar)
    } else {
      rows.push({ trade: item.trade, bars: [bar] })
    }
  }
  const inRange = today >= from && today <= to
  return { from, to, rows, today: inRange ? percent((daysBetween(from, today) + 0.5) / span) : null }
}

export function scheduleBeyondFinish(items: ScheduleItem[], finishOn: string | undefined, today: string): string {
  if (!finishOn) {
    return ''
  }
  return items.reduce((latest, item) => (item.endsOn >= today && item.endsOn > finishOn && item.endsOn > latest ? item.endsOn : latest), '')
}
