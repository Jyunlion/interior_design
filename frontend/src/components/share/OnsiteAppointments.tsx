import type { ShareAppointment } from '../../api/types.ts'
import { appointmentDayLabel, appointmentWhen, upcomingAppointments } from '../../lib/appointments.ts'
import { todayInTaipei } from '../../lib/format.ts'

function OnsiteAppointments({ appointments }: { appointments: ShareAppointment[] }) {
  const today = todayInTaipei()
  const upcoming = upcomingAppointments(appointments, today)
  if (upcoming.length === 0) {
    return null
  }
  return (
    <section className="onsite stack" aria-label="需要您到場">
      <h2>需要您到場</h2>
      <ul className="group">
        {upcoming.map((appointment, index) => {
          const dayLabel = appointmentDayLabel(appointment.startsOn, today)
          return (
            <li key={`${appointment.startsOn}-${appointment.startsAt}-${index}`} className="group__item onsite__item">
              <span className="onsite__when">
                {dayLabel && <span className="badge badge--requested">{dayLabel}</span>}
                {appointmentWhen(appointment)}
              </span>
              <span className="group__title">{appointment.title}</span>
              <span className="muted">地點：{appointment.place || '案場'}</span>
              {appointment.note && <span className="muted">{appointment.note}</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default OnsiteAppointments
