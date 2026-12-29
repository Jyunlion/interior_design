import type { ShareAppointment } from '../../api/types.ts'
import { appointmentWhen } from '../../lib/appointments.ts'
import { appointmentDayLabel } from '../../lib/appointmentDays.ts'

function AppointmentSummary({ appointment, today }: { appointment: ShareAppointment; today: string }) {
  const rescheduling = appointment.reply?.status === 'reschedule'
  const dayLabel = !appointment.moving && !rescheduling && appointmentDayLabel(appointment.startsOn, today)
  return (
    <>
      <span className="group__title">{appointment.title}</span>
      <span className="onsite__when">
        {dayLabel && <span className="badge badge--requested">{dayLabel}</span>}
        {rescheduling && '原本 '}
        {appointmentWhen(appointment)}
      </span>
      <span className="muted">地點：{appointment.place || '案場'}</span>
      {appointment.note && <span className="muted">{appointment.note}</span>}
    </>
  )
}

export default AppointmentSummary
