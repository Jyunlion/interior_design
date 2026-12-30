import type { CrewDates, CrewScheduleVisit } from '../api/types.ts'
import { addDays, formatDayRange } from './dateText.ts'
import { weekdayLabels, weekdayOf } from './workCalendar.ts'

export const tapeDayCount = 14

export type TapeMark = 'sure' | 'asked' | 'off' | 'clash'

export type TapeLane = { key: string; name: string; note?: string; href?: string; spoken: string; marks: (TapeMark | null)[] }

export type TapeDay = { day: string; weekday: string; date: string; startsWeek: boolean }

function shortDate(day: string, first: boolean): string {
  const date = Number(day.slice(8, 10))
  return date === 1 && !first ? `${Number(day.slice(5, 7))}/1` : String(date)
}

export function tapeDays(from: string): TapeDay[] {
  return Array.from({ length: tapeDayCount }, (_, index) => {
    const day = addDays(from, index)
    return { day, weekday: weekdayLabels[weekdayOf(day)], date: shortDate(day, index === 0), startsWeek: index > 0 && weekdayOf(day) === 1 }
  })
}

function covers({ startsOn, endsOn }: CrewDates, day: string): boolean {
  return startsOn <= day && day <= endsOn
}

type TapeVisit = Pick<CrewScheduleVisit, 'id' | 'trade' | 'caseName' | 'address' | 'startsOn' | 'endsOn' | 'confirmed' | 'calledOff' | 'offDays'>

function markOf(visits: TapeVisit[], day: string): TapeMark | null {
  const here = visits.filter((visit) => covers(visit, day))
  if (here.length === 0) {
    return null
  }
  const working = here.filter(({ offDays = [] }) => !offDays.some(({ date }) => date === day))
  if (working.length === 0) {
    return 'off'
  }
  return working.some(({ confirmed }) => confirmed) ? 'sure' : 'asked'
}

function spokenVisit(visit: TapeVisit): string {
  return `${visit.trade} ${formatDayRange(visit.startsOn, visit.endsOn)}${visit.confirmed ? '' : '，還沒確認'}`
}

export const visitAnchor = (id: number) => `visit-${id}`

export function visitLanes(visits: TapeVisit[], from: string): TapeLane[] {
  const until = addDays(from, tapeDayCount - 1)
  const lanes = new Map<string, TapeVisit[]>()
  for (const visit of visits) {
    if (!visit.calledOff && visit.startsOn <= until && visit.endsOn >= from) {
      const key = `${visit.caseName}|${visit.address}`
      lanes.set(key, [...(lanes.get(key) ?? []), visit])
    }
  }
  const days = tapeDays(from)
  return [...lanes].map(([key, own]) => ({ key, name: own[0].caseName, note: own.some(({ confirmed }) => confirmed) ? undefined : '還沒確認', href: `#${visitAnchor(own[0].id)}`, spoken: own.map(spokenVisit).join('；'), marks: days.map(({ day }) => markOf(own, day)) }))
}

export function askedTapeFrom(startsOn: string, today: string): string {
  if (startsOn <= addDays(today, 7)) {
    return today
  }
  return addDays(startsOn, -((weekdayOf(startsOn) + 6) % 7))
}

export function askedLanes(asked: CrewDates, bookedDays: string[], from: string): TapeLane[] {
  const days = tapeDays(from).map(({ day }) => day)
  const booked = days.filter((day) => bookedDays.includes(day))
  const lanes: TapeLane[] = [
    { key: 'asked', name: '這次', spoken: formatDayRange(asked.startsOn, asked.endsOn), marks: days.map((day) => (covers(asked, day) ? (booked.includes(day) ? 'clash' : 'asked') : null)) },
  ]
  return booked.length === 0 ? lanes : [...lanes, { key: 'booked', name: '您已經排的', spoken: spokenDays(booked), marks: days.map((day) => (booked.includes(day) ? 'sure' : null)) }]
}

export function clashDays(asked: CrewDates, bookedDays: string[]): string[] {
  return bookedDays.filter((day) => covers(asked, day))
}

export function spokenDays(days: string[]): string {
  const runs: CrewDates[] = []
  for (const day of days) {
    const last = runs.at(-1)
    if (last && addDays(last.endsOn, 1) === day) {
      last.endsOn = day
    } else {
      runs.push({ startsOn: day, endsOn: day })
    }
  }
  return runs.map(({ startsOn, endsOn }) => formatDayRange(startsOn, endsOn)).join('、')
}
