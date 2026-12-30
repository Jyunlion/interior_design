import type { CaseCrewAssignment, CrewReadiness } from '../api/types.ts'
import { crewReviewState } from './crewDoneReview.ts'
import { assignmentInsuranceWarning } from './crewInsurance.ts'
import { claimBlockedByPay } from './crewPay.ts'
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

export function crewFold(crew: CaseCrewAssignment, crews: CaseCrewAssignment[], today: string, readiness?: CrewReadiness, shared: SharedNotes = noSharedNotes): CrewFold | null {
  if (waitsForDesigner(crew) || tellsNextTrade(crew, crews, today)) {
    return null
  }
  if (settled(crew)) {
    return { kind: 'done', note: joined([!shared.has('done') && '✓ 已確認完工', photosOf(crew) > 0 && `${photosOf(crew)} 張照片`, !shared.has('payOpen') && crewPayExpense(crew) !== null && '工錢還沒記完', !shared.has('payUnset') && claimBlockedByPay(crew) && '還沒講好工錢']) }
  }
  if (crew.doneAt || cardsStayOpen(crews)) {
    return null
  }
  const missing = readiness?.gaps.filter(({ kind }) => kind !== 'crew').length ?? 0
  return { kind: 'ahead', note: joined([missing > 0 && `缺 ${missing} 項`, assignmentInsuranceWarning(crew, today)?.level === 'danger' && '意外險會過期']) }
}
