import { useState } from 'react'
import { Link } from 'react-router'
import type { Appointment, Case } from '../../api/types.ts'
import { agendaPath, bookMeetingPath, caseVisitsPath } from '../../lib/agendaPath.ts'
import { appointmentWhen } from '../../lib/appointments.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import { newTimeText, visitPath } from '../../lib/todayAgenda.ts'
import { appointmentDayLabel, stillOn, upcomingAppointments } from '../../lib/appointmentDays.ts'

function NextMeeting({ caseData }: { caseData: Case }) {
  const [visits, setVisits] = useState<Appointment[] | null>(null)
  const [error, setError] = useState('')
  const today = todayInTaipei()

  useFreshLoad(
    caseData.id,
    () => casePageApi.listCaseAppointments(caseData.id),
    ({ appointments }) => {
      setVisits(upcomingAppointments(appointments, today))
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  const next = visits && stillOn(visits)[0]
  const moving = visits?.find((visit) => visit.moving)
  const day = next && appointmentDayLabel(next.startsOn, today)
  return (
    <section className="next-meeting" aria-label="下次見面">
      {next && (
        <Link className="next-meeting__visit" to={caseVisitsPath(caseData.id)}>
          <span className="next-meeting__when">{[day, appointmentWhen(next)].filter(Boolean).join(' ')}</span>
          <span className="next-meeting__what">{[next.title, next.place].filter(Boolean).join('・')}</span>
        </Link>
      )}
      {moving && (
        <Link className="next-meeting__visit" to={visitPath(moving)}>
          <span className="next-meeting__when">{newTimeText(moving)}</span>
        </Link>
      )}
      {visits && !next && !moving && (
        <span className="next-meeting__visit">
          <span>還沒約下次見面</span>
          {!caseData.archivedAt && (
            <Link className="next-meeting__book" to={bookMeetingPath(caseData.id)}>
              約時間
            </Link>
          )}
        </span>
      )}
      <ErrorText message={error} />
      <Link className="button button--secondary" to={agendaPath(caseData.id)}>
        準備這次要談的
      </Link>
    </section>
  )
}

export default NextMeeting
