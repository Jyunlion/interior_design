import type { CaseSummary, CrewFixWait } from '../api/types.ts'
import { crewLabel } from './drawingUpdates.ts'
import { addDays } from './dateText.ts'

type Fixer = Pick<CrewFixWait, 'trade' | 'crewName'>

type Pace = Pick<CrewFixWait, 'state' | 'sentOn' | 'neededOn'>

export function fixerName({ trade, crewName }: Fixer): string {
  return crewName ? crewLabel({ trade, crewName }) : `${trade}師傅`
}

export function holdsUpNextCrew({ state, sentOn = '', neededOn }: Pace, today: string): boolean {
  return state === 'waiting' && sentOn < today && neededOn !== undefined && neededOn <= addDays(today, 1)
}

export function nextCrewText({ forTrade, neededOn }: Pick<CrewFixWait, 'forTrade' | 'neededOn'>, today: string): string {
  if (!neededOn || neededOn > addDays(today, 1)) {
    return ''
  }
  return neededOn > today ? `${forTrade}明天進場` : `${forTrade}在場等`
}

function rank(wait: CrewFixWait, today: string): number {
  return holdsUpNextCrew(wait, today) ? 0 : ['unsent', 'reported', 'waiting'].indexOf(wait.state) + 1
}

function waitText(wait: CrewFixWait, today: string): string {
  const who = fixerName(wait)
  if (wait.state === 'unsent') {
    return `請${who}回來改，還沒傳給師傅`
  }
  if (wait.state === 'reported') {
    return `${who}說改好了，等你看過`
  }
  return [holdsUpNextCrew(wait, today) ? `${who}還沒改好` : `等${who}回來改`, nextCrewText(wait, today)].filter(Boolean).join('，')
}

export function crewFixesText(waits: CrewFixWait[], today: string): string {
  const [first] = [...waits].sort((a, b) => rank(a, today) - rank(b, today))
  return `${waitText(first, today)}${waits.length > 1 ? `（共 ${waits.length} 件）` : ''}`
}

export function crewFixDue({ crewFixes = [] }: CaseSummary, today: string): string | undefined {
  return crewFixes.some(({ state }) => state !== 'waiting') ? today : undefined
}

export function crewFixSiteDay({ crewFixes = [] }: CaseSummary, today: string): string | undefined {
  const days = crewFixes.filter((wait) => holdsUpNextCrew(wait, today)).map(({ neededOn = today }) => (neededOn < today ? today : neededOn))
  return days.sort()[0]
}

export function crewFixesReported({ crewFixes = [] }: Pick<CaseSummary, 'crewFixes'>): number {
  return crewFixes.filter(({ state }) => state === 'reported').length
}
