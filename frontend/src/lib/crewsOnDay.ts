import type { CrewAssignment, OffDay } from '../api/types.ts'
import { taipeiDay } from './dateText.ts'

export function crewsOnDay<T extends CrewAssignment>(assignments: T[], isoDate: string): T[] {
  return assignments.filter((a) => a.startsOn <= isoDate && isoDate <= a.endsOn)
}

export function doneOnDay(assignment: CrewAssignment, isoDate: string): boolean {
  return assignment.doneAt !== null && taipeiDay(assignment.doneAt) === isoDate
}

export function offDayOf(assignment: Pick<CrewAssignment, 'offDays'>, isoDate: string): OffDay | undefined {
  return assignment.offDays?.find((day) => day.date === isoDate)
}

export function finishedBefore(assignment: CrewAssignment, isoDate: string): boolean {
  return assignment.doneAt !== null && isoDate > taipeiDay(assignment.doneAt)
}

export function listedOnDay(assignment: CrewAssignment, isoDate: string): boolean {
  if (finishedBefore(assignment, isoDate)) {
    return false
  }
  return doneOnDay(assignment, isoDate) || !offDayOf(assignment, isoDate)
}

export function scheduledCrewsOnDay<T extends CrewAssignment>(assignments: T[], isoDate: string): T[] {
  return crewsOnDay(assignments, isoDate).filter((a) => listedOnDay(a, isoDate))
}

export function offCasesOnDay(assignments: CrewAssignment[], isoDate: string): string {
  const cases = new Map<number, string>()
  for (const assignment of crewsOnDay(assignments, isoDate)) {
    const off = offDayOf(assignment, isoDate)
    if (off && !finishedBefore(assignment, isoDate) && !doneOnDay(assignment, isoDate) && !cases.has(assignment.caseId)) {
      cases.set(assignment.caseId, `${assignment.caseName}（${off.reason}）`)
    }
  }
  return [...cases.values()].join('、')
}
