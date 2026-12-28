import type { CrewAssignment, CrewAssignmentInput, DraftTrade, PhotoList, UsualCrew, WorkCalendar, WorkStandardList } from '../api/types.ts'
import { suggestedPhotoNames } from './photoLists.ts'
import type { VisitDates } from './scheduleBoard.ts'
import { linesForTrade } from './tradeLists.ts'
import { addWorkingDays, nextWorkingDay, workingDaysBetween } from './workCalendar.ts'
import { maxStandards } from './workStandards.ts'
import { formatDay, addDays } from './dateText.ts'

export const maxDraftDays = 60

export type DraftRow = DraftTrade & { crewName: string; overlap: number; left: boolean }

export type PlannedRow = DraftRow & VisitDates & { offset: number; room: number }

export type DraftPlan = { rows: PlannedRow[]; endsOn: string; workDays: number }

function usualCrew(crews: UsualCrew[]): string {
  const [first] = crews
  return first && (first.cases > 0 || crews.length === 1) ? first.name : ''
}

export function draftRows(trades: DraftTrade[]): DraftRow[] {
  return trades.map((trade) => ({ ...trade, crewName: usualCrew(trade.crews), overlap: 0, left: false }))
}

export function firstDraftDay(calendar: WorkCalendar | undefined, today: string, startOn: string, visits: Pick<CrewAssignment, 'endsOn'>[]): string {
  const [latest] = [addDays(today, 1), startOn, ...visits.map(({ endsOn }) => addDays(endsOn, 1))].sort().reverse()
  return nextWorkingDay(calendar, latest)
}

export function draftPlan(rows: DraftRow[], startsOn: string, calendar: WorkCalendar | undefined): DraftPlan {
  const first = nextWorkingDay(calendar, startsOn)
  const dayAt = (offset: number) => addWorkingDays(calendar, first, offset)
  let room = 0
  const planned = rows
    .filter(({ left }) => !left)
    .map((row) => {
      const overlap = Math.min(row.overlap, room)
      const offset = room - overlap
      const entry = { ...row, overlap, offset, room, startsOn: dayAt(offset), endsOn: dayAt(offset + row.days - 1) }
      room = Math.max(room, offset + row.days)
      return entry
    })
  return { rows: planned, endsOn: room > 0 ? dayAt(room - 1) : '', workDays: room }
}

export function moveRow(rows: DraftRow[], trade: string, step: 1 | -1): DraftRow[] {
  const shown = rows.filter(({ left }) => !left)
  const from = shown.findIndex((row) => row.trade === trade)
  const other = shown[from + step]
  return other ? rows.map((row) => (row.trade === trade ? other : row === other ? shown[from] : row)) : rows
}

export type FinishFit = { late: boolean; text: string }

export function finishFit(endsOn: string, finishOn: string, calendar: WorkCalendar | undefined): FinishFit | null {
  if (!endsOn || !finishOn) {
    return null
  }
  const planned = `預計完工 ${formatDay(finishOn)}`
  const late = endsOn > finishOn
  return { late, text: late ? `比${planned}晚 ${Math.max(1, workingDaysBetween(calendar, addDays(finishOn, 1), endsOn))} 個工作天` : `來得及，${planned}` }
}

type SavedLists = { photoLists: PhotoList[]; workStandards: WorkStandardList[]; listedElsewhere: string[] }

export function draftVisits(rows: PlannedRow[], { photoLists, workStandards, listedElsewhere }: SavedLists): CrewAssignmentInput[] {
  const listed = new Set(listedElsewhere)
  return rows.map(({ trade, crewName, crews, startsOn, endsOn }) => {
    const photoList = suggestedPhotoNames(photoLists, trade).filter((name) => !listed.has(name))
    photoList.forEach((name) => listed.add(name))
    const standards = linesForTrade(workStandards, trade, maxStandards)
    return {
      trade,
      crewName,
      crewPhone: crews.find(({ name }) => name === crewName)?.phone ?? '',
      startsOn,
      endsOn,
      note: '',
      agreedPay: null,
      dayRate: null,
      sundayWork: false,
      ...(photoList.length > 0 && { photoList }),
      ...(standards.length > 0 && { standards }),
    }
  })
}
