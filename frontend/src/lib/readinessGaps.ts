import type { Case, CaseSummary, CrewAssignment, CrewReadiness, ReadinessGap } from '../api/types.ts'
import { formatDay } from './dateText.ts'
import { keyPlace } from './keyPlace.ts'
import { leftOpenText } from './leftOpen.ts'
import { listNames } from './clientListNames.ts'
import { listedNames, startsSoon } from './crewReadiness.ts'

export const drawingsOnLineLabel = '圖用 LINE 傳，這案不提醒'

export function readinessOf(summary: CaseSummary | undefined, assignmentId: number): CrewReadiness | undefined {
  return summary?.crewReadiness?.find((crew) => crew.assignmentId === assignmentId)
}

export function withoutDrawingUpdates(readiness: CrewReadiness | undefined): CrewReadiness | undefined {
  const gaps = (readiness?.gaps ?? []).filter((gap) => gap.kind !== 'drawing_update')
  return readiness && gaps.length > 0 ? { ...readiness, gaps } : undefined
}

export function withoutCrewGap(readiness: CrewReadiness | undefined): CrewReadiness | undefined {
  const gaps = (readiness?.gaps ?? []).filter((gap) => gap.kind !== 'crew')
  return readiness && gaps.length > 0 ? { ...readiness, gaps } : undefined
}

const toldOnce: ReadonlySet<ReadinessGap['kind']> = new Set(['issue', 'rework', 'unreported', 'photos', 'drawing'])

export function withoutRepeatedGaps(readiness: CrewReadiness[]): CrewReadiness[] {
  const told = new Set<string>()
  const about = ({ kind, id }: ReadinessGap) => `${kind}-${id}`
  return [...readiness]
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((crew) => {
      const gaps = crew.gaps.filter((gap) => !toldOnce.has(gap.kind) || !told.has(about(gap)))
      gaps.forEach((gap) => told.add(about(gap)))
      return { ...crew, gaps }
    })
    .filter((crew) => crew.gaps.length > 0)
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

function listGapText(name: string, { asked, edited, sent, leftOpen, undecided = 0 }: ReadinessGap): string {
  if (leftOpen) {
    return `${name}${leftOpenText(undecided)}`
  }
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
    case 'drawing_missing':
      return `還沒有圖：${nameList(names)}`
    case 'outlets':
      return listGapText(listNames.outlets, gap)
    case 'cabinets':
      return listGapText(listNames.cabinets, gap)
    case 'lights':
      return listGapText(listNames.lights, gap)
    case 'doors':
      return listGapText(listNames.doors, gap)
    case 'aircons':
      return listGapText(listNames.aircons, gap)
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
    case 'keys':
      if (gap.arranged) {
        return `${names.join('、')}在${keyPlace(gap.holder)}，約好了還沒拿到`
      }
      return `${names.join('、')}在${keyPlace(gap.holder)}，${gap.holder?.kind === 'me' ? '還沒交給師傅' : gap.holder?.kind === 'client' ? '要先跟業主拿' : '請他交接過來'}`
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
    case 'doors_review':
      return reviewText(listNames.doors, gap)
    case 'aircons_review':
      return reviewText(listNames.aircons, gap)
    case 'sizes':
      return `業主還沒填 ${names.length} 項家電家具尺寸：${nameList(names)}`
    case 'surfaces':
      return `面材表還有 ${gap.undecided ?? 0} 項沒定`
    case 'sizes_changed':
      return `業主改了已用在圖上的尺寸：${nameList(names)}`
    case 'selection_price':
      return `${names.length} 項選材有價差，還沒${gap.beforeSigning ? '放進報價' : '做成變更單'}：${nameList(names)}`
  }
}
