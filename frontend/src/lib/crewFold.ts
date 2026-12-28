import type { CaseCrewAssignment, CrewReadiness } from '../api/types.ts'
import { crewReviewState } from './crewDoneReview.ts'
import { assignmentInsuranceWarning } from './crewInsurance.ts'
import { crewPayExpense } from './crewPayExpense.ts'
import { owedPhotoItems } from './photoLists.ts'
import { cardsStayOpen, noSharedNotes, type SharedNotes } from './sharedNotes.ts'
import { photosOf } from './siteVisits.ts'
import { pendingWorkOrders } from './workOrders.ts'

export type CrewFold = { kind: 'done' | 'ahead'; note: string }

function tellsNextTrade(crew: CaseCrewAssignment, crews: CaseCrewAssignment[], today: string): boolean {
  const next = crew.nextTrade
  if (!next || next.startsOn < today) {
    return false
  }
  const before = crews.filter(({ nextTrade }) => nextTrade?.assignmentId === next.assignmentId)
  return before.every((other) => other.id === crew.id || other.endsOn < crew.endsOn || (other.endsOn === crew.endsOn && other.id < crew.id))
}

function waitsForDesigner(crew: CaseCrewAssignment): boolean {
  return Boolean(crew.reschedule || crew.doneChange) || pendingWorkOrders(crew.workOrders).some((order) => order.objectedAt) || crew.unfinished.length > 0
}

function settled(crew: CaseCrewAssignment): boolean {
  const photosMissing = owedPhotoItems(crew.photoItems ?? []).length > 0
  return crewReviewState(crew) === 'confirmed' && !photosMissing
}

function joined(parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join('・')
}

export function saysAsked(shared: SharedNotes): boolean {
  return shared.has('notAsked') || shared.has('notConfirmed')
}

function confirmedNote({ confirmedAt, confirmedByPhone }: CaseCrewAssignment, shared: SharedNotes): string {
  if (!confirmedAt || shared.has(confirmedByPhone ? 'confirmedByPhone' : 'confirmed')) {
    return ''
  }
  return confirmedByPhone ? '電話確認進場' : '師傅已確認進場'
}

export function crewFold(crew: CaseCrewAssignment, crews: CaseCrewAssignment[], today: string, unseen: string, readiness?: CrewReadiness, shared: SharedNotes = noSharedNotes): CrewFold | null {
  if (waitsForDesigner(crew) || tellsNextTrade(crew, crews, today)) {
    return null
  }
  if (settled(crew)) {
    return { kind: 'done', note: joined([!shared.has('done') && '✓ 已確認完工', photosOf(crew) > 0 && `${photosOf(crew)} 張照片`, !shared.has('payOpen') && crewPayExpense(crew) !== null && '工錢還沒記完']) }
  }
  if (crew.doneAt || cardsStayOpen(crews)) {
    return null
  }
  return {
    kind: 'ahead',
    note:
      joined([
        crew.endsOn < today && !shared.has('overdue') && '過了預定完工日還沒回報',
        readiness && `${saysAsked(shared) ? '另' : '還'}缺 ${readiness.gaps.length} 項`,
        unseen && !shared.has('unseen') && '改過的內容師傅還沒看過',
        !shared.has('insurance') && assignmentInsuranceWarning(crew, today)?.level === 'danger' && '意外險會過期',
      ]) || confirmedNote(crew, shared),
  }
}
