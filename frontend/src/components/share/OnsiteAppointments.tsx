import type { ShareAppointment } from '../../api/types.ts'
import { appointmentWhen } from '../../lib/appointments.ts'
import { awaitsReply } from '../../lib/clientTodoList.ts'
import { todayInTaipei } from '../../lib/format.ts'
import AddToCalendarLink from './AddToCalendarLink.tsx'
import AppointmentReplyControl from './AppointmentReplyControl.tsx'
import AppointmentSummary from './AppointmentSummary.tsx'
import FoldLink from './FoldLink.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'
import { appointmentCalendarUrl } from '../../api/shareUrls.ts'
import { stillOn, upcomingAppointments } from '../../lib/appointmentDays.ts'

type Props = UpdateProps & { appointments: ShareAppointment[] }

function OnsiteAppointments({ token, appointments, onUpdated }: Props) {
  const today = todayInTaipei()
  const upcoming = upcomingAppointments(appointments, today)
  if (upcoming.length === 0) {
    return null
  }
  const [next] = stillOn(upcoming)
  return (
    <ShareFold id="onsite-title" title="需要您到場" meta={`${upcoming.length > 1 ? `${upcoming.length} 次，` : ''}${next ? `最近 ${appointmentWhen(next)}` : '要改時間'}`}>
      <ul className="group">
        {upcoming.map((appointment) => (
          <li key={appointment.id} className="group__item">
            <AppointmentSummary appointment={appointment} today={today} />
            {!appointment.moving && <AddToCalendarLink href={appointmentCalendarUrl(token, appointment.id)} label={`把「${appointment.title}」加入行事曆`} />}
            {awaitsReply(appointment) ? (
              <FoldLink to={`client-todo-appointment-${appointment.id}`} className="client-fold__back no-print">
                還沒回覆，到上面回覆
              </FoldLink>
            ) : (
              <AppointmentReplyControl token={token} appointment={appointment} today={today} onUpdated={onUpdated} />
            )}
          </li>
        ))}
      </ul>
    </ShareFold>
  )
}

export default OnsiteAppointments
