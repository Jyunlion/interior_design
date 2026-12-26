import { Link } from 'react-router'
import type { CrewAssignment, ScheduledCrew, WorkCalendar } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import type { ShiftTarget } from '../../lib/crewShift.ts'
import { assignmentInsuranceWarning } from '../../lib/crewInsurance.ts'
import { canExtend, canMove, type Clash } from '../../lib/scheduleBoard.ts'
import { formatDayRange, schedulePath } from '../../lib/schedule.ts'
import { rangeOffDaysText, crewCalendar, workingDaysHint } from '../../lib/workCalendar.ts'
import PhoneAgreements from '../phone/PhoneAgreements.tsx'
import ClashLines from './ClashLines.tsx'
import MoveVisit, { type DeskChange } from './MoveVisit.tsx'

type Props = { crew: ScheduledCrew; calendar?: WorkCalendar; clashes: Clash[]; today: string; onMoved: (saved?: CrewAssignment) => void; onAgreed: () => void; onShift: (target: ShiftTarget) => void; desk?: DeskChange }

function CrewVisitDetails({ crew, calendar, clashes, today, onMoved, onAgreed, onShift, desk }: Props) {
  const crewDays = crewCalendar(calendar, crew.sundayWork)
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
        <p className={crew.confirmedAt ? 'crew-status crew-status--confirmed' : 'muted'}>{crew.confirmedAt ? '師傅已確認進場' : '師傅還沒確認進場'}</p>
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
      <div className="button-row button-row--split">
        {crew.crewPhone && (
          <a className="button button--secondary" href={telHref(crew.crewPhone)} data-call={`visit:${crew.id}`} aria-label={`撥打給${crew.crewName || crew.trade}`}>
            撥打
          </a>
        )}
        <Link className="button button--secondary" to={schedulePath(crew.caseId, crew.id)}>
          {crew.reschedule ? '回覆改期 ›' : '看這筆排程 ›'}
        </Link>
      </div>
      <PhoneAgreements place={{ visitId: crew.id, contactId: 0 }} crewName={crew.crewName} visit={crew} agreements={crew.phoneAgreements ?? []} onChanged={onAgreed} />
    </>
  )
}

export default CrewVisitDetails
