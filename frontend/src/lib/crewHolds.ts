import type { CrewOutletLine, ShareCrew, ShareCrewIssue, ShareCrewSelection } from '../api/types.ts'
import { coverHoldText, coverHoldTitle } from './coverHolds.ts'
import { beingFixed, crewIssueProgressHints, crewIssueProgressLabel, issueLabel } from './crewIssues.ts'
import { crewSwapHold } from './crewSelections.ts'
import { crewMaterialStatus } from './crewMaterials.ts'
import { neighborState } from './crewNeighbors.ts'
import { crewReviewState } from './crewDoneReview.ts'
import { cabinetPending, cabinetsForTrade, cabinetTitle } from './cabinets.ts'
import { doorPending, doorTitle } from './doors.ts'
import { airconPending, airconTitle } from './aircons.ts'
import { lightPending, lightTitle } from './lights.ts'
import { outletPending, requestedKind } from './outlets.ts'
import { addDays } from './dateText.ts'
import { selectionTitle } from './selectionDecisions.ts'

export const crewHoldsTitle = '先不要做'

export type CrewHold = { key: string; what: string; why: string }

const holdsWithoutFold = 3
const holdsAboveFold = 2

export function foldedHolds(holds: CrewHold[]): number {
  return holds.length > holdsWithoutFold ? holds.length - holdsAboveFold : 0
}

const holdingIssues: ShareCrewIssue['progress'][] = ['preparing', 'client_pending', 'client_rejected']

function selectionHold(key: string, held: ShareCrewSelection[], why: string): CrewHold[] {
  return held.length > 0 ? [{ key, what: held.map(selectionTitle).join('、'), why }] : []
}

function issueHold(issue: ShareCrewIssue): CrewHold[] {
  const what = `「${issueLabel(issue.description)}」`
  if (issue.progress === 'waiting' && issue.waiting) {
    return [{ key: `issue-${issue.id}`, what, why: '停下來等設計師回覆' }]
  }
  if (beingFixed(issue)) {
    return [{ key: `issue-${issue.id}`, what, why: `${crewIssueProgressLabel(issue).text}，這一處先不要蓋住` }]
  }
  return holdingIssues.includes(issue.progress) ? [{ key: `issue-${issue.id}`, what, why: crewIssueProgressHints[issue.progress] ?? '' }] : []
}

export function unfinishedPrevious(crew: Pick<ShareCrew, 'neighbors' | 'startsOn' | 'doneAt'>, today: string) {
  const previous = crew.neighbors.find((neighbor) => neighbor.previous)
  return previous && !crew.doneAt && previous.status !== 'done' && crew.startsOn <= addDays(today, 1) ? previous : undefined
}

function previousHold(crew: ShareCrew, today: string): CrewHold[] {
  const previous = (crew.issues ?? []).some(beingFixed) ? undefined : unfinishedPrevious(crew, today)
  return previous ? [{ key: 'previous', what: `前一個工種${previous.trade}${neighborState(previous, today).text}`, why: crew.startsOn > today ? '進場前先 LINE 問設計師' : '先 LINE 問設計師再做' }] : []
}

function drawingHolds(crew: ShareCrew): CrewHold[] {
  return (crew.drawingUpdates ?? []).map((update) => ({ key: `drawing-${update.documentId}`, what: update.title, why: '圖面更新了，舊圖不要再照著做' }))
}

function outletHold({ outlets }: ShareCrew): CrewHold[] {
  if (outlets?.revising) {
    return [{ key: 'outlets', what: '開關插座', why: '設計師正在修改，先不要開槽配線' }]
  }
  return outlets && outlets.lines.length > 0 && !outlets.confirmedAt ? [{ key: 'outlets', what: '開關插座', why: '還在等業主確認，數量和高度可能會改' }] : []
}

function pendingOutletHold({ outlets }: ShareCrew): CrewHold[] {
  const pending = outlets?.confirmedAt ? outlets.lines.filter(outletPending) : []
  const asked = pending.filter(({ kind, checking }) => checking || kind === requestedKind)
  const lineHold = (key: string, held: CrewOutletLine[], why: string) => (held.length > 0 ? [{ key, what: held.map(({ space, kind, purpose }) => `${space} ${purpose || kind}`).join('、'), why }] : [])
  return [...lineHold('outlets-pending', asked, '業主補充的還沒定案，等設計師通知'), ...lineHold('outlets-height', pending.filter((line) => !asked.includes(line)), '高度還沒定，先不要開槽')]
}

function cabinetHold({ cabinets }: ShareCrew): CrewHold[] {
  if (!cabinets?.revising) {
    return []
  }
  return [{ key: 'cabinets', what: '櫃體', why: cabinets.confirmedAt ? '設計師正在修改，先不要下料' : '業主還沒確認尺寸和材質，先不要下料' }]
}

function pendingCabinetHold({ cabinets, trade }: ShareCrew): CrewHold[] {
  const { mine, unclear } = cabinetsForTrade(cabinets?.lines ?? [], trade)
  const pending = cabinets && !cabinets.revising ? [...mine, ...unclear].filter(cabinetPending) : []
  return pending.length > 0 ? [{ key: 'cabinets-pending', what: pending.map(cabinetTitle).join('、'), why: '尺寸或做法還沒定案，等設計師通知再下料' }] : []
}

function lightHold({ lights }: ShareCrew): CrewHold[] {
  if (!lights?.revising) {
    return []
  }
  return [{ key: 'lights', what: '燈具', why: lights.confirmedAt ? '設計師正在修改，先不要開孔裝燈' : '業主還沒確認種類和數量，先不要開孔裝燈' }]
}

function pendingLightHold({ lights }: ShareCrew): CrewHold[] {
  const pending = lights && !lights.revising ? lights.lines.filter(lightPending) : []
  return pending.length > 0 ? [{ key: 'lights-pending', what: pending.map(lightTitle).join('、'), why: '還沒定案，等設計師通知再裝' }] : []
}

function doorHold({ doors }: ShareCrew): CrewHold[] {
  if (!doors?.revising) {
    return []
  }
  return [{ key: 'doors', what: '室內門', why: doors.confirmedAt ? '設計師正在修改，先不要做門框、訂門' : '業主還沒確認尺寸和開向，先不要做門框、訂門' }]
}

function pendingDoorHold({ doors }: ShareCrew): CrewHold[] {
  const pending = doors && !doors.revising ? doors.lines.filter(doorPending) : []
  return pending.length > 0 ? [{ key: 'doors-pending', what: pending.map(doorTitle).join('、'), why: '尺寸或開向還沒定案，等設計師通知再做' }] : []
}

function airconHold({ aircons }: ShareCrew): CrewHold[] {
  if (!aircons?.revising) {
    return []
  }
  return [{ key: 'aircons', what: '冷氣', why: aircons.confirmedAt ? '設計師正在修改，先不要配管、拉冷氣的電' : '業主還沒確認冷氣的位置和大小，先不要配管、拉冷氣的電' }]
}

function pendingAirconHold({ aircons }: ShareCrew): CrewHold[] {
  const pending = aircons && !aircons.revising ? aircons.lines.filter(airconPending) : []
  return pending.length > 0 ? [{ key: 'aircons-pending', what: pending.map(airconTitle).join('、'), why: '還有沒定的地方，等設計師通知再做' }] : []
}

function holdsAfterDone(crew: ShareCrew): CrewHold[] {
  return [
    ...(crew.outlets?.revising || (crew.contentUpdate?.afterDone && crew.contentUpdate.outlets) ? outletHold(crew) : []),
    ...(crew.cabinets?.confirmedAt ? cabinetHold(crew) : []),
    ...(crew.lights?.confirmedAt ? lightHold(crew) : []),
    ...(crew.doors?.confirmedAt ? doorHold(crew) : []),
    ...(crew.aircons?.confirmedAt ? airconHold(crew) : []),
  ]
}

function materialHold(crew: ShareCrew): CrewHold[] {
  const late = (crew.materials ?? []).filter((material) => material.lateForCrew)
  return late.length > 0 ? [{ key: 'materials', what: late.map((material) => `${material.item}（${crewMaterialStatus(material)}）`).join('、'), why: '料晚於您進場日，還沒到' }] : []
}

export function crewHolds(crew: ShareCrew, today: string, drawingsShown = false): CrewHold[] {
  if (crew.doneAt && crewReviewState(crew) !== 'rework') {
    return holdsAfterDone(crew)
  }
  const selections = crew.selections ?? []
  return [
    ...(crew.coverHolds ?? []).map((hold, index) => ({ key: `cover-${index}`, what: coverHoldTitle, why: coverHoldText(hold) })),
    ...previousHold(crew, today),
    ...(drawingsShown ? [] : drawingHolds(crew)),
    ...(crew.issues ?? []).flatMap(issueHold),
    ...selectionHold('selections-waiting', selections.filter((selection) => selection.waiting), '還在等業主確認，先不要施作'),
    ...selectionHold('selections-changing', selections.filter((selection) => selection.changing), crewSwapHold),
    ...selectionHold('selections-unsigned', selections.filter((selection) => !selection.waiting && !selection.changing && selection.priceUnsigned), '款式定了，價錢還沒簽，先等設計師通知'),
    ...outletHold(crew),
    ...pendingOutletHold(crew),
    ...lightHold(crew),
    ...pendingLightHold(crew),
    ...doorHold(crew),
    ...pendingDoorHold(crew),
    ...airconHold(crew),
    ...pendingAirconHold(crew),
    ...cabinetHold(crew),
    ...pendingCabinetHold(crew),
    ...materialHold(crew),
  ]
}
