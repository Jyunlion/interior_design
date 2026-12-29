import { type ReactNode, useState } from 'react'
import type { CaseCrewAssignment, CrewReadiness } from '../../api/types.ts'
import { assignmentInsuranceWarning } from '../../lib/crewInsurance.ts'
import { payTermsOf } from '../../lib/crewPay.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { missingPhotoItems } from '../../lib/photoLists.ts'
import { readinessGapText } from '../../lib/readinessGaps.ts'
import '../../styles/visit-rest.css'

type Props = { assignment: CaseCrewAssignment; missing?: CrewReadiness; forced: boolean; children: ReactNode }

function leftToPrepare(assignment: CaseCrewAssignment, missing?: CrewReadiness): string[] {
  const today = todayInTaipei()
  const photos = missingPhotoItems(assignment.photoItems ?? []).length
  return [
    ...(missing?.gaps ?? []).map((gap) => readinessGapText(gap, assignment.startsOn, today)),
    payTermsOf(assignment) ? '' : '還沒講好工錢',
    assignmentInsuranceWarning(assignment, today)?.level === 'hint' ? '還沒記意外險' : '',
    photos > 0 ? `要拍 ${photos} 項照片` : '',
  ].filter(Boolean)
}

function VisitRest({ assignment, missing, forced, children }: Props) {
  const [choice, setChoice] = useState<{ forced: boolean; open: boolean } | null>(null)
  const open = choice?.forced === forced ? choice.open : forced
  const left = leftToPrepare(assignment, missing)
  return (
    <details className="visit-rest" open={open} onToggle={(event) => setChoice({ forced, open: event.currentTarget.open })}>
      <summary>
        <span className="visit-rest__main">
          <strong>{left.length > 0 ? `還要準備 ${left.length} 件` : '工錢與發包單'}</strong>
          {!open && left.length > 0 && <span className="visit-rest__names">{left.join('・')}</span>}
        </span>
      </summary>
      <div className="visit-rest__body">{children}</div>
    </details>
  )
}

export default VisitRest
