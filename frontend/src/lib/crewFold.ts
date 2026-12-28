import type { CaseCrewAssignment, CrewReadiness } from '../api/types.ts'
import { crewReviewState } from './crewDoneReview.ts'
import { assignmentInsuranceWarning } from './crewInsurance.ts'
import { crewPayExpense } from './expensePrefill.ts'
import { owedPhotoItems } from './photoLists.ts'
import { photosOf } from './siteVisits.ts'
import { pendingWorkOrders } from './workOrders.ts'

const alwaysOpenCrews = 3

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

export function crewFold(crew: CaseCrewAssignment, crews: CaseCrewAssignment[], today: string, unseen: string, readiness?: CrewReadiness): CrewFold | null {
  if (waitsForDesigner(crew) || tellsNextTrade(crew, crews, today)) {
    return null
  }
  if (settled(crew)) {
    return { kind: 'done', note: joined(['✓ 已確認完工', photosOf(crew) > 0 && `${photosOf(crew)} 張照片`, crewPayExpense(crew) !== null && '工錢還沒記完']) }
  }
  if (crew.doneAt || crews.length <= alwaysOpenCrews) {
    return null
  }
  return {
    kind: 'ahead',
    note:
      joined([
        crew.endsOn < today && '過了預定完工日還沒回報',
        readiness && `還缺 ${readiness.gaps.length} 項`,
        unseen && '改過的內容師傅還沒看過',
        assignmentInsuranceWarning(crew, today)?.level === 'danger' && '意外險會過期',
      ]) || (crew.confirmedAt ? (crew.confirmedByPhone ? '電話確認進場' : '師傅已確認進場') : ''),
  }
}
