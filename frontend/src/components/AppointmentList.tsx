import { Link } from 'react-router'
import type { Appointment } from '../api/types.ts'
import { appointmentWhen } from '../lib/appointments.ts'
import { todayInTaipei } from '../lib/format.ts'
import { meetsSoon } from '../lib/meetingAgenda.ts'
import AgendaLink from './AgendaLink.tsx'

function AppointmentList({ appointments }: { appointments: Appointment[] }) {
  const today = todayInTaipei()
  return (
    <ul className="group">
      {appointments.map((appointment) => (
        <li key={appointment.intakeId ? `intake-${appointment.intakeId}` : appointment.id}>
          <Link className="group__link" to={appointment.intakeId ? `/intakes?open=${appointment.intakeId}` : `/cases/${appointment.caseId}?tab=schedule`}>
            <span className="group__main">
              <span className="group__title">{appointment.intakeId ? '新客見面' : `業主到場：${appointment.title}`}</span>
              <span className="muted">
                {appointment.caseName || '未命名的新客'}・{appointmentWhen(appointment)}
                {appointment.place && `・${appointment.place}`}
              </span>
            </span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </Link>
          {!appointment.intakeId && meetsSoon(appointment.startsOn, today) && <AgendaLink caseId={appointment.caseId} name={appointment.caseName} />}
        </li>
      ))}
    </ul>
  )
}

export default AppointmentList
