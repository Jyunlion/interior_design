import type { Appointment, Case, CrewAssignment } from '../api/types.ts'
import { lastCaseKey } from './quickDraftKeys.ts'
import { scheduledCrewsOnDay } from './crewsOnDay.ts'
import { isFields, load, store } from './deviceStore.ts'

export type QuickCase = { id: number; name: string; today: string }

const knownKey = 'quickCases'

type Known = { day: string; cases: QuickCase[] }

function isQuickCase(value: unknown): value is QuickCase {
  return isFields(value) && typeof value.id === 'number' && typeof value.name === 'string' && typeof value.today === 'string'
}

export function rememberCases(day: string, cases: QuickCase[]): void {
  store(knownKey, { day, cases })
}

export function rememberedCases(day: string): { cases: QuickCase[]; fromToday: boolean } {
  const known = load<Known>(knownKey, (value) => typeof value.day === 'string' && Array.isArray(value.cases) && value.cases.every(isQuickCase))
  if (!known) {
    return { cases: [], fromToday: false }
  }
  const fromToday = known.day === day
  return { cases: fromToday ? known.cases : known.cases.map((c) => ({ ...c, today: '' })), fromToday }
}

const byTime = (a: Appointment, b: Appointment) => (a.startsAt || '99').localeCompare(b.startsAt || '99')

export function quickCases(cases: Pick<Case, 'id' | 'name'>[], visits: Appointment[], crews: CrewAssignment[], day: string): QuickCase[] {
  const reasons = new Map<number, string>()
  const add = (caseId: number, reason: string) => reasons.has(caseId) || reasons.set(caseId, reason)
  visits.filter((visit) => !visit.intakeId && !visit.moving).sort(byTime).forEach((visit) => add(visit.caseId, ['今天', visit.startsAt, visit.title || '見業主'].filter(Boolean).join(' ')))
  scheduledCrewsOnDay(crews, day).forEach((crew) => add(crew.caseId, `今天有${crew.trade}`))
  const named = (id: number) => cases.find((c) => c.id === id)
  const today = [...reasons].flatMap(([id, reason]) => {
    const found = named(id)
    return found ? [{ id, name: found.name, today: reason }] : []
  })
  return [...today, ...cases.filter((c) => !reasons.has(c.id)).map(({ id, name }) => ({ id, name, today: '' }))]
}

export function lastCaseId(): number {
  return load<{ id: number }>(lastCaseKey, (value) => typeof value.id === 'number')?.id ?? 0
}

export function guessCase(cases: QuickCase[], lastUsed: number): QuickCase | undefined {
  const last = cases.find((c) => c.id === lastUsed)
  return last?.today ? last : (cases.find((c) => c.today) ?? last ?? cases[0])
}
