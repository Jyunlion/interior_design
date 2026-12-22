import type { Case, CaseSummary, CrewDrawingStatus, CrewDrawingView, DrawingChange, UnseenDrawing } from '../api/types.ts'
import { taipeiDate } from './documents.ts'
import { formatShortDate } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { formatDay } from './schedule.ts'

export const revisionKinds = ['尺寸', '位置', '材質', '取消']

export const seenButtonLabel = '我看過新版'

export function revisionNote(kinds: string[], text: string): string {
  return [revisionKinds.filter((kind) => kinds.includes(kind)).join('、'), text.trim()].filter(Boolean).join('：')
}

const anchorPrefix = 'document-'

export function drawingAnchor(groupId: number): string {
  return `${anchorPrefix}${groupId}`
}

export function isDrawingAnchor(anchor: string): boolean {
  return anchor.startsWith(anchorPrefix)
}

export function drawingUpdatesPath(caseId: number, unseen: Pick<UnseenDrawing, 'groupId'>[]): string {
  const path = `/cases/${caseId}?tab=documents`
  return unseen.length > 0 ? `${path}#${drawingAnchor(unseen[0].groupId)}` : path
}

export function unseenCrewCount(summary: Pick<CaseSummary, 'unseenDrawings'>): number {
  return new Set((summary.unseenDrawings ?? []).map((drawing) => drawing.assignmentId)).size
}

export function crewLabel({ trade, crewName }: { trade: string; crewName?: string }): string {
  return [trade, crewName].filter(Boolean).join(' ')
}

export function unseenDrawingText(unseen: UnseenDrawing[]): string {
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
  const [year, month, day] = taipeiDate(previous.confirmedAt).split('-').map(Number)
  return `上次確認的是第 ${previous.version} 版（${previous.confirmedBy}，${year}/${month}/${day}）`
}
