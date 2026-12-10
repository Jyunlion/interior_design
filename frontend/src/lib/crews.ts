import type { Crew, CrewAssignmentInput } from '../api/types.ts'

export function findCrew(crews: Crew[], name: string, trade: string): Crew | undefined {
  const wanted = name.trim()
  if (!wanted) {
    return undefined
  }
  const named = crews.filter((crew) => crew.name === wanted)
  return named.find((crew) => crew.trade === trade.trim()) ?? named[0]
}

export function crewAutofill(crews: Crew[], input: CrewAssignmentInput, name: string): Partial<CrewAssignmentInput> {
  const crew = findCrew(crews, name, input.trade)
  const patch: Partial<CrewAssignmentInput> = { crewName: name }
  if (!crew) {
    return patch
  }
  if (!input.trade.trim()) {
    patch.trade = crew.trade
  }
  if (!input.crewPhone.trim() && crew.phone) {
    patch.crewPhone = crew.phone
  }
  return patch
}

export function crewOptions(crews: Crew[], trade: string): Crew[] {
  const wanted = trade.trim()
  if (!wanted) {
    return crews
  }
  return [...crews.filter((crew) => crew.trade === wanted), ...crews.filter((crew) => crew.trade !== wanted)]
}

export function knownTrades(crews: Crew[]): string[] {
  return [...new Set(crews.map((crew) => crew.trade).filter(Boolean))]
}
