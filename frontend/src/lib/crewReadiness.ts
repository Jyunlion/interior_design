import type { Case, CaseSummary, CrewAssignment, CrewReadiness, ReadinessGap } from '../api/types.ts'
import { followUpDays } from './attention.ts'
import { datesPending } from './crewDatesPending.ts'
import { listNames } from './clientList.ts'
import { todayInTaipei } from './format.ts'
import { addDays, formatDay, scheduleAnchor } from './schedule.ts'

const listedNames = 3
const readinessWindowDays = 7

type GapKind = ReadinessGap['kind']

export function readinessOf(summary: CaseSummary | undefined, assignmentId: number): CrewReadiness | undefined {
  return summary?.crewReadiness?.find((crew) => crew.assignmentId === assignmentId)
}

export function withoutDrawingUpdates(readiness: CrewReadiness | undefined): CrewReadiness | undefined {
  const gaps = (readiness?.gaps ?? []).filter((gap) => gap.kind !== 'drawing_update')
  return readiness && gaps.length > 0 ? { ...readiness, gaps } : undefined
}

export function withoutRepeatedIssues(readiness: CrewReadiness[]): CrewReadiness[] {
  const told = new Set<number | undefined>()
  return [...readiness]
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((crew) => {
      const gaps = crew.gaps.filter((gap) => gap.kind !== 'issue' || !told.has(gap.id))
      gaps.filter((gap) => gap.kind === 'issue').forEach((gap) => told.add(gap.id))
      return { ...crew, gaps }
    })
    .filter((crew) => crew.gaps.length > 0)
}

export function startsSoon(startsOn: string, today: string): boolean {
  return startsOn <= addDays(today, readinessWindowDays)
}

type ReadyCase = Pick<Case, 'archivedAt' | 'acceptedAt'> & { summary?: CaseSummary }
type ReadyCrew = Pick<CrewAssignment, 'id' | 'startsOn' | 'doneAt' | 'confirmedAt'>

export function nothingMissingText(caseData: ReadyCase, assignments: ReadyCrew[], today: string): string {
  if (caseData.archivedAt || caseData.acceptedAt || !caseData.summary) {
    return ''
  }
  const ahead = assignments.filter((crew) => !crew.doneAt && crew.startsOn >= today)
  const soon = ahead.filter((crew) => startsSoon(crew.startsOn, today))
  const ready = (crews: ReadyCrew[]) => crews.length > 0 && crews.every((crew) => crew.confirmedAt && !readinessOf(caseData.summary, crew.id))
  const checked = '師傅都確認了，沒有查到還缺的選材、材料、圖面、開關插座表或照片。'
  if (ready(ahead)) {
    return `還沒進場的 ${ahead.length} 組：${checked}`
  }
  return ready(soon) ? `7 天內進場的 ${soon.length} 組：${checked}` : ''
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

export function readinessCovers(summary: CaseSummary, kind: 'selections' | 'outlets' | 'cabinets' | 'lights'): boolean {
  return (summary.crewReadiness ?? []).some((crew) => crew.gaps.some((gap) => gap.kind === kind))
}

function countOf(gaps: ReadinessGap[], kind: GapKind): number {
  return gaps.filter((gap) => gap.kind === kind).reduce((sum, gap) => sum + (kind === 'selections' || kind === 'selection_options' ? (gap.names?.length ?? 0) : 1), 0)
}

function gapsInShort(gaps: ReadinessGap[]): string {
  const counted: [number, string][] = [
    [countOf(gaps, 'selections') + countOf(gaps, 'selection_options'), '項選材'],
    [countOf(gaps, 'material'), '項材料'],
    [countOf(gaps, 'drawing'), '份圖面簽名'],
  ]
  return [
    ...counted.filter(([count]) => count > 0).map(([count, unit]) => `${count} ${unit}`),
    ...gaps.filter((gap) => gap.kind === 'rework').map((gap) => `${gap.trade}補做`),
    ...gaps.filter((gap) => gap.kind === 'unreported').map((gap) => `${gap.trade}完工`),
    ...gaps.filter((gap) => gap.kind === 'photos').map((gap) => `${gap.trade}照片`),
    ...(countOf(gaps, 'outlets') > 0 ? ['開關插座表確認'] : []),
    ...(countOf(gaps, 'cabinets') > 0 ? ['櫃體表確認'] : []),
    ...(countOf(gaps, 'lights') > 0 ? ['燈具表確認'] : []),
    ...(countOf(gaps, 'crew') > 0 ? ['師傅確認'] : []),
  ].join('、')
}

export function readinessDetail(crews: CrewReadiness[]): string {
  const [first] = crews
  const others = crews.length > 1 ? `（另有 ${crews.length - 1} 組）` : ''
  return `${first.trade} ${formatDay(first.startsOn)}進場，還缺 ${gapsInShort(first.gaps)}${others}`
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

function nameList(names: string[]): string {
  return names.length > listedNames ? `${names.slice(0, listedNames).join('、')}等` : names.join('、')
}

function materialText(gap: ReadinessGap, startsOn: string, today: string): string {
  const item = gap.names?.[0] ?? '材料'
  if (!gap.dueOn) {
    return `${item}還沒有到貨日`
  }
  if (gap.dueOn < today) {
    return `${item}原訂 ${formatDay(gap.dueOn)}到，還沒到`
  }
  return gap.dueOn > startsOn ? `${item} ${formatDay(gap.dueOn)}才到` : `${item}預計 ${formatDay(gap.dueOn)}到，還沒到`
}

function reviewText(name: string, { count = 0 }: ReadinessGap): string {
  return `業主在${name}補充或寫了備註，${count} 項還沒看過`
}

function listGapText(name: string, { asked, edited, sent }: ReadinessGap): string {
  if (edited) {
    return `${name}有修改還沒傳給業主確認`
  }
  if (asked) {
    return `業主請你修改${name}`
  }
  return sent ? `業主還沒確認${name}` : `${name}還沒傳給業主確認`
}

export function readinessGapText(gap: ReadinessGap, startsOn: string, today: string): string {
  const names = gap.names ?? []
  switch (gap.kind) {
    case 'selections':
      return gap.sent ? `業主還沒確認 ${names.length} 項選材：${nameList(names)}` : `${names.length} 項選材還沒傳給業主確認：${nameList(names)}`
    case 'selection_options':
      return `業主都不喜歡 ${names.length} 項選材，要補新選項：${nameList(names)}`
    case 'material':
      return materialText(gap, startsOn, today)
    case 'drawing':
      return gap.sent ? `業主還沒簽圖面：${nameList(names)}` : `圖面還沒傳給業主簽：${nameList(names)}`
    case 'outlets':
      return listGapText(listNames.outlets, gap)
    case 'cabinets':
      return listGapText(listNames.cabinets, gap)
    case 'lights':
      return listGapText(listNames.lights, gap)
    case 'rework':
      return `前面的${gap.trade}補做還沒完成`
    case 'unreported':
      return `前面的${gap.trade} ${formatDay(gap.dueOn ?? '')}該完工，還沒回報`
    case 'photos':
      if (gap.reason) {
        return `前面的${gap.trade}說「${gap.reason}」，${names.length} 項沒拍，等你確認：${nameList(names)}`
      }
      return `前面的${gap.trade}還有 ${names.length} 項沒拍，封起來就看不到：${nameList(names)}`
    case 'issue':
      return `${gap.trade}師傅停下來等你回覆：${nameList(names)}`
    case 'drawing_update':
      return `圖面更新，師傅還沒按「我看過新版」：${nameList(names)}`
    case 'crew':
      return gap.sent ? '師傅還沒確認進場' : '還沒請師傅確認進場'
    case 'quote':
      return gap.sent ? `業主還沒確認${names[0]}` : `${names[0]}還沒傳給業主確認`
    case 'change_order':
      return gap.sent ? `業主還沒簽變更單：${names[0]}` : `變更單還沒傳給業主簽：${names[0]}`
    case 'needs':
      return listGapText(listNames.needs, gap)
    case 'proposal':
      if (gap.asked) {
        return `業主請你修改${names[0]}`
      }
      return gap.sent ? `業主還沒回覆${names[0]}` : `${names[0]}還沒傳給業主`
    case 'needs_review':
      return reviewText(listNames.needs, gap)
    case 'outlets_review':
      return reviewText(listNames.outlets, gap)
    case 'cabinets_review':
      return reviewText(listNames.cabinets, gap)
    case 'lights_review':
      return reviewText(listNames.lights, gap)
    case 'sizes':
      return `業主還沒填 ${names.length} 項家電家具尺寸：${nameList(names)}`
    case 'sizes_changed':
      return `業主改了已用在圖上的尺寸：${nameList(names)}`
    case 'selection_price':
      return `${names.length} 項選材有價差，還沒${gap.beforeSigning ? '放進報價' : '做成變更單'}：${nameList(names)}`
  }
}
