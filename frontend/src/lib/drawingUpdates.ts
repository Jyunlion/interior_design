import type { Case, CaseSummary, CrewDrawingStatus, CrewDrawingView, DrawingChange, UnseenDrawing } from '../api/types.ts'
import { formatShortDate } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { contentSectionNames } from './crewSections.ts'
import { fullDate, taipeiDay } from './dateText.ts'
import { formatDay, scheduleAnchor } from './schedule.ts'

export const revisionKinds = ['尺寸', '位置', '材質', '取消']

export const seenButtonLabel = '我看過新版'

export function revisionNote(kinds: string[], text: string): string {
  return [revisionKinds.filter((kind) => kinds.includes(kind)).join('、'), text.trim()].filter(Boolean).join('：')
}

const anchorPrefix = 'document-'

export function drawingAnchor(groupId: number): string {
  return `${anchorPrefix}${groupId}`
}

export const drawingPath = (caseId: number, groupId: number) => `/cases/${caseId}/drawings/${groupId}`

export function groupInAnchor(anchor: string): number {
  return isDrawingAnchor(anchor) ? Number(anchor.slice(anchorPrefix.length)) : 0
}

export function isDrawingAnchor(anchor: string): boolean {
  return anchor.startsWith(anchorPrefix)
}

export function unseenChangesPath(caseId: number, { unseenDrawings = [], unseenCrewChanges = [] }: UnseenSummary): string {
  return unseenCrewChanges.length > 0 ? `/cases/${caseId}?tab=schedule#${scheduleAnchor(unseenCrewChanges[0].assignmentId)}` : drawingUpdatesPath(caseId, unseenDrawings)
}

function drawingUpdatesPath(caseId: number, unseen: Pick<UnseenDrawing, 'groupId'>[]): string {
  return unseen.length > 0 ? drawingPath(caseId, unseen[0].groupId) : `/cases/${caseId}?tab=documents`
}

type UnseenSummary = Pick<CaseSummary, 'unseenDrawings' | 'unseenCrewChanges'>

export function unseenByCrews(summary: UnseenSummary): { assignmentId: number; startsOn: string }[] {
  return [...(summary.unseenDrawings ?? []), ...(summary.unseenCrewChanges ?? [])]
}

export function unseenCrewCount(summary: UnseenSummary): number {
  return new Set(unseenByCrews(summary).map(({ assignmentId }) => assignmentId)).size
}

export function unseenCrewsLabel(summaries: UnseenSummary[]): string {
  const drawings = summaries.some((summary) => summary.unseenDrawings?.length)
  const content = summaries.some((summary) => summary.unseenCrewChanges?.length)
  if (!content) {
    return '圖面更新，師傅還沒看過'
  }
  return drawings ? '圖面或施工內容改了，師傅還沒看過' : '施工內容改了，師傅還沒看過'
}

export function crewLabel({ trade, crewName }: { trade: string; crewName?: string }): string {
  return [trade, crewName].filter(Boolean).join(' ')
}

export function unseenChangesText({ unseenDrawings = [], unseenCrewChanges = [] }: UnseenSummary): string {
  const [first] = unseenCrewChanges
  if (!first) {
    return unseenDrawingText(unseenDrawings)
  }
  const more = unseenCrewChanges.length + unseenDrawings.length - 1
  return `${crewLabel(first)}：改了${first.sections.map((section) => contentSectionNames[section]).join('、')}${more > 0 ? `，另有 ${more} 筆` : ''}`
}

function unseenDrawingText(unseen: UnseenDrawing[]): string {
  const [first] = unseen
  const more = unseen.length > 1 ? `，另有 ${unseen.length - 1} 筆` : ''
  return `${crewLabel(first)}：${first.title} 第 ${first.version} 版${more}`
}

const stateRank: Record<CrewDrawingStatus['state'], number> = { waiting: 0, unopened: 1, unlinked: 2, seen: 3 }

export function crewsNotSeen(crews: CrewDrawingStatus[], groupId: number): CrewDrawingStatus[] {
  return crews
    .filter((crew) => crew.groupId === groupId && crew.state !== 'seen')
    .sort((a, b) => stateRank[a.state] - stateRank[b.state] || a.startsOn.localeCompare(b.startsOn))
}

export function crewDrawingStatusText(crew: Pick<CrewDrawingStatus, 'state' | 'startsOn'>, today: string): string {
  const when = crew.startsOn <= today ? '施工中' : `${formatDay(crew.startsOn)}進場`
  switch (crew.state) {
    case 'waiting':
      return `${when}・還沒按「${seenButtonLabel}」`
    case 'unopened':
      return `${when}・還沒打開連結`
    case 'unlinked':
      return `${when}・還沒傳連結`
    case 'seen':
      return `${when}・看過了`
  }
}

export function changeTexts(changes: DrawingChange[]): string[] {
  const noted = changes.filter((change) => change.note)
  return noted.map((change) => (changes.length > 1 ? `第 ${change.version} 版改了：${change.note}` : `這版改了：${change.note}`))
}

export function drawingUpdateMessage(caseData: Pick<Case, 'name'>, crew: CrewDrawingStatus): string {
  return [
    `${crewGreeting(crew.crewName, '師傅您好')}，「${caseData.name}」的圖面更新了：${crew.title} 第 ${crew.version} 版（${formatShortDate(crew.updatedAt)}）`,
    ...changeTexts(crew.changes),
    '之前存在手機裡的舊圖請不要再照著做。',
    crew.state === 'waiting' ? `麻煩打開連結看新圖，看完按「${seenButtonLabel}」：` : '新圖在連結裡：',
  ].join('\n')
}

export function viewRecordText(view: CrewDrawingView): string {
  return `第 ${view.version} 版・${crewLabel(view)}`
}

export function previousApprovalText(previous: { version: number; confirmedAt: string; confirmedBy: string }): string {
  return `上次確認的是第 ${previous.version} 版（${previous.confirmedBy}，${fullDate(taipeiDay(previous.confirmedAt))}）`
}
