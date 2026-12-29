import type { Case, CaseSummary, CrewReadiness, ReadinessGap } from '../api/types.ts'
import { followUpDays } from './attention.ts'
import { datesPending } from './crewDatesPending.ts'
import { todayInTaipei } from './format.ts'
import { formatDay, addDays } from './dateText.ts'
import { scheduleAnchor } from './casePlaces.ts'
import { keyPlace } from './keyPlace.ts'
import { listNames } from './clientListNames.ts'

export const listedNames = 3
const listsWaitedFor = ['outlets', 'cabinets', 'lights', 'doors', 'aircons'] as const
const readinessWindowDays = 7

type GapKind = ReadinessGap['kind']

export function startsSoon(startsOn: string, today: string): boolean {
  return startsOn <= addDays(today, readinessWindowDays)
}

export function homeReadiness(summary: CaseSummary, today = todayInTaipei(), remindedElsewhere: ReadonlySet<number> = new Set()): CrewReadiness[] {
  return listedReadiness(summary, (crew) => !remindedElsewhere.has(crew.assignmentId) && crew.startsOn > addDays(today, 1) && crew.startsOn <= addDays(today, followUpDays))
}

export function casePageReadiness(summary: CaseSummary, today: string): CrewReadiness[] {
  return listedReadiness(summary, (crew) => crew.startsOn > today && crew.startsOn <= addDays(today, followUpDays)).filter((crew) => startsSoon(crew.startsOn, today))
}

function listedReadiness(summary: CaseSummary, asksToConfirm: (crew: CrewReadiness) => boolean): CrewReadiness[] {
  const unreported = new Set((summary.delayRisks ?? []).filter((risk) => risk.kind === 'unreported').map((risk) => risk.assignmentId))
  const askedElsewhere = datesPending(summary)
  function listed(crew: CrewReadiness, gap: ReadinessGap): boolean {
    switch (gap.kind) {
      case 'issue':
      case 'drawing_update':
        return false
      case 'unreported':
        return !unreported.has(gap.id)
      case 'crew':
        return Boolean(gap.sent) && !askedElsewhere.has(crew.assignmentId) && asksToConfirm(crew)
      default:
        return true
    }
  }
  return (summary.crewReadiness ?? [])
    .map((crew) => ({ ...crew, gaps: crew.gaps.filter((gap) => listed(crew, gap)) }))
    .filter((crew) => crew.gaps.length > 0)
}

export function readinessCovers(summary: CaseSummary, kind: 'selections' | 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons', today = todayInTaipei()): boolean {
  return (summary.crewReadiness ?? []).some((crew) => startsSoon(crew.startsOn, today) && crew.gaps.some((gap) => gap.kind === kind))
}

function countOf(gaps: ReadinessGap[], kind: GapKind): number {
  return gaps.filter((gap) => gap.kind === kind).reduce((sum, gap) => sum + (kind === 'selections' || kind === 'selection_options' ? (gap.names?.length ?? 0) : 1), 0)
}

function missingDrawings(gaps: ReadinessGap[]): string {
  const names = gaps.flatMap((gap) => (gap.kind === 'drawing_missing' ? (gap.names ?? []) : []))
  return names.length > listedNames ? `${names.slice(0, listedNames).join('、')}等 ${names.length} 張圖` : names.join('、')
}

function lateMaterials(gaps: ReadinessGap[]): string {
  const names = gaps.flatMap((gap) => (gap.kind === 'material' ? [gap.names?.[0] ?? '材料'] : []))
  return names.length > 1 ? `${names[0]}等 ${names.length} 項材料` : names.join('')
}

function namedGaps(gaps: ReadinessGap[]): string {
  return [missingDrawings(gaps), lateMaterials(gaps)].filter(Boolean).join('、')
}

function gapsInShort(gaps: ReadinessGap[]): string {
  const counted: [number, string][] = [
    [countOf(gaps, 'selections') + countOf(gaps, 'selection_options'), '項選材'],
    [countOf(gaps, 'drawing'), '份圖面簽名'],
  ]
  return [
    ...gaps.filter((gap) => gap.kind === 'keys').map((gap) => `${(gap.names ?? []).join('、')}（${gap.arranged ? '約好了還沒拿到' : `在${keyPlace(gap.holder)}`}）`),
    ...[namedGaps(gaps)].filter(Boolean),
    ...counted.filter(([count]) => count > 0).map(([count, unit]) => `${count} ${unit}`),
    ...gaps.filter((gap) => gap.kind === 'rework').map((gap) => `${gap.trade}補做`),
    ...gaps.filter((gap) => gap.kind === 'unreported').map((gap) => `${gap.trade}完工`),
    ...gaps.filter((gap) => gap.kind === 'photos').map((gap) => `${gap.trade}照片`),
    ...listsWaitedFor.flatMap((kind) => gaps.filter((gap) => gap.kind === kind).map((gap) => `${listNames[kind]}${gap.leftOpen ? '定完' : '確認'}`)),
    ...(countOf(gaps, 'crew') > 0 ? ['師傅確認'] : []),
  ].join('、')
}

export function readinessDetail(crews: CrewReadiness[]): string {
  const [first] = crews
  const others = crews.slice(1)
  const named = others.filter(({ gaps }) => namedGaps(gaps))
  const unnamed = others.length - named.length
  const rest = [...named.map(({ trade, gaps }) => `${trade}缺${namedGaps(gaps)}`), ...(unnamed > 0 ? [`另有 ${unnamed} 組`] : [])].join('；')
  return `${first.trade} ${formatDay(first.startsOn)}進場，還缺 ${gapsInShort(first.gaps)}${rest && `（${rest}）`}`
}

export type UnreadyCase = { c: Pick<Case, 'id' | 'name'>; crews: CrewReadiness[] }

export function readinessCaseList(cases: UnreadyCase[]): string {
  const soonest = cases.map(({ c, crews }) => ({ name: c.name, first: crews[0] })).sort((a, b) => a.first.startsOn.localeCompare(b.first.startsOn))
  const shown = soonest.slice(0, 2).map(({ name, first }) => `${name} ${first.trade} ${formatDay(first.startsOn)}`)
  return `${shown.join('、')}${soonest.length > shown.length ? ` 等 ${soonest.length} 案` : ''}`
}

export function readinessPath(caseId: number, crews: CrewReadiness[]): string {
  const path = `/cases/${caseId}?tab=schedule`
  return crews.length > 0 ? `${path}#${scheduleAnchor(crews[0].assignmentId)}` : path
}
