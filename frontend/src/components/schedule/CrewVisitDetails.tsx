import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { CrewAssignment, ScheduledCrew, WorkCalendar } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import type { ShiftTarget } from '../../lib/crewShift.ts'
import { confirmedText, waitsForPhoneConfirm } from '../../lib/phoneConfirm.ts'
import { assignmentInsuranceWarning } from '../../lib/crewInsurance.ts'
import { canExtend, canMove, type Clash } from '../../lib/scheduleBoard.ts'
import { standInPath } from '../../lib/standInPath.ts'
import { rangeOffDaysText, crewCalendar, workingDaysHint } from '../../lib/workCalendar.ts'
import PhoneConfirm from '../phone/PhoneConfirm.tsx'
import PhoneAgreements from '../phone/PhoneAgreements.tsx'
import ClashLines from './ClashLines.tsx'
import MoveVisit, { type DeskChange } from './MoveVisit.tsx'
import { formatDayRange } from '../../lib/dateText.ts'
import { schedulePath } from '../../lib/casePlaces.ts'

type Props = { crew: ScheduledCrew; calendar?: WorkCalendar; clashes: Clash[]; today: string; onMoved: (saved?: CrewAssignment) => void; onAgreed: () => void; onShift: (target: ShiftTarget) => void; desk?: DeskChange }

function CrewVisitDetails({ crew, calendar, clashes, today, onMoved, onAgreed, onShift, desk }: Props) {
  const crewDays = crewCalendar(calendar, crew.sundayWork, crew.coveredDays)
  const confirmed = confirmedText(crew)
  const status = <p className={confirmed ? 'crew-status crew-status--confirmed' : 'muted'}>{confirmed ? `${confirmed}進場` : '師傅還沒確認進場'}</p>
  const insurance = assignmentInsuranceWarning(crew, today)
  return (
    <>
      <p className="visit-sheet__site">{crew.caseName}</p>
      <div>
        <p className="visit-sheet__dates">{formatDayRange(crew.startsOn, crew.endsOn)}</p>
        <p className="muted">{[workingDaysHint(crewDays, crew.startsOn, crew.endsOn), rangeOffDaysText(crewDays, crew.startsOn, crew.endsOn).replace('這段期間有不能施工的日子：', '不能施工：')].filter(Boolean).join('，')}</p>
      </div>
      {crew.doneAt ? (
        <span className="badge badge--confirmed visit-sheet__status">已完工</span>
      ) : (
        <VisitConfirm crew={crew} today={today} status={status} onChanged={onAgreed} />
      )}
      {crew.reschedule && (
        <p className="text-danger">
          師傅要求改期到 {formatDayRange(crew.reschedule.startsOn, crew.reschedule.endsOn)}：{crew.reschedule.reason}
        </p>
      )}
      <ClashLines clashes={clashes} caseId={crew.caseId} />
      {insurance?.level === 'danger' && <p className="text-danger">{insurance.text}</p>}
      {crew.note && <p className="pre-wrap">{crew.note}</p>}
      {(canMove(crew, today) || canExtend(crew, today)) && <MoveVisit crew={crew} calendar={calendar} today={today} onMoved={onMoved} onShift={onShift} desk={desk} />}
      <div className="visit-sheet__actions">
        {crew.crewPhone && (
          <a className="button button--secondary" href={telHref(crew.crewPhone)} data-call={`visit:${crew.id}`} aria-label={`撥打給${crew.crewName || crew.trade}`}>
            撥打
          </a>
        )}
        {crew.doneAt === null && crew.endsOn >= today && (
          <Link className="button button--secondary" to={standInPath(crew.id)}>
            {crew.crewName ? '找別人來做' : '找師傅來做'}
          </Link>
        )}
        <Link className="button button--secondary" to={schedulePath(crew.caseId, crew.id)}>
          {crew.reschedule ? '回覆改期 ›' : '看這筆排程 ›'}
        </Link>
      </div>
      <PhoneAgreements place={{ visitId: crew.id, contactId: 0 }} crewName={crew.crewName} visit={crew} agreements={crew.phoneAgreements ?? []} onChanged={onAgreed} />
    </>
  )
}

function VisitConfirm({ crew, today, status, onChanged }: Pick<Props, 'crew' | 'today'> & { status: ReactNode; onChanged: () => void }) {
  if (!crew.confirmedByPhone && !waitsForPhoneConfirm(crew, today)) {
    return status
  }
  return (
    <PhoneConfirm visitId={crew.id} who={crew.crewName} byPhone={crew.confirmedByPhone === true} onChanged={onChanged}>
      {status}
    </PhoneConfirm>
  )
}

export default CrewVisitDetails
