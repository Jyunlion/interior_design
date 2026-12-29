import type { CaseCrewAssignment, CaseDocument, CaseDrawingViews } from '../api/types.ts'
import { daysWaitingSince, waitedTooLong } from './clientReminders.ts'
import { lastConfirmed, type DocumentGroup } from './documents.ts'
import { crewsNotSeen } from './drawingUpdates.ts'
import { crewsMissingPins } from './pinChanges.ts'

export type ApprovalStage = 'none' | 'unsent' | 'waiting' | 'late' | 'signed'

export function waitingDaysOf({ approval }: Pick<CaseDocument, 'approval'>, today: string): number {
  return approval?.sentAt && !approval.confirmedAt ? daysWaitingSince(approval.sentAt, today) : 0
}

export function approvalStage(document: Pick<CaseDocument, 'approval'>, today: string): ApprovalStage {
  const { approval } = document
  if (!approval) {
    return 'none'
  }
  if (approval.confirmedAt) {
    return 'signed'
  }
  if (!approval.shareToken) {
    return approval.sentAt ? 'waiting' : 'none'
  }
  if (!approval.sentAt) {
    return 'unsent'
  }
  return waitedTooLong(waitingDaysOf(document, today)) ? 'late' : 'waiting'
}

export type CrewNews = { crewViews: CaseDrawingViews; crews: CaseCrewAssignment[] }

export function crewsToTell({ crewViews, crews }: CrewNews, groupId: number): number {
  return new Set([...crewsNotSeen(crewViews.crews, groupId).map(({ assignmentId }) => assignmentId), ...crewsMissingPins(crews, groupId).map(({ id }) => id)]).size
}

export type SheetStatus = { text: string; tone: 'todo' | 'done' | 'quiet' }

export function sheetStatus({ latest, older }: DocumentGroup, news: CrewNews, today: string): SheetStatus | null {
  const stage = approvalStage(latest, today)
  const waiting = [
    ...(stage === 'unsent' ? ['還沒傳給業主'] : stage === 'waiting' || stage === 'late' ? ['等業主簽名'] : []),
    ...(crewsToTell(news, latest.groupId) > 0 ? ['師傅還沒看'] : []),
  ]
  if (waiting.length > 0) {
    return { text: waiting.join('・'), tone: 'todo' }
  }
  if (stage === 'signed') {
    return { text: '定案', tone: 'done' }
  }
  return lastConfirmed(older) ? { text: '這版還沒請業主簽', tone: 'todo' } : null
}

export type WaitingLine = { key: string; text: string; groupId: number; drawing: boolean }

export function waitingLines(groups: DocumentGroup[], news: CrewNews, today: string): WaitingLine[] {
  const found = (key: string, wanted: (group: DocumentGroup) => boolean, text: (count: string) => string): WaitingLine[] =>
    [true, false].flatMap((drawing) => {
      const matching = groups.filter((group) => (group.latest.category === 'drawing') === drawing && wanted(group))
      const longest = [...matching].sort((a, b) => waitingDaysOf(b.latest, today) - waitingDaysOf(a.latest, today))[0]
      return longest ? [{ key: `${key}-${drawing}`, text: text(`${matching.length} ${drawing ? '張' : '份文件'}`), groupId: longest.latest.groupId, drawing }] : []
    })
  const stageOf = ({ latest }: DocumentGroup) => approvalStage(latest, today)
  return [
    ...found('unsent', (group) => stageOf(group) === 'unsent', (count) => `${count}還沒傳給業主`),
    ...found('replaced', (group) => stageOf(group) === 'none' && group.latest.category === 'drawing' && lastConfirmed(group.older) !== undefined, (count) => `${count}換了新版，還沒請業主簽`),
    ...found('client', (group) => ['waiting', 'late'].includes(stageOf(group)), (count) => `${count}等業主簽名`),
    ...found('crews', ({ latest }) => latest.category === 'drawing' && crewsToTell(news, latest.groupId) > 0, (count) => `${count}師傅還沒看`),
  ]
}
