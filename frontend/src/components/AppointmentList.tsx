import { Link } from 'react-router'
import type { Appointment } from '../api/types.ts'
import { appointmentWhen } from '../lib/appointments.ts'

function AppointmentList({ appointments }: { appointments: Appointment[] }) {
  return (
    <ul className="group">
      {appointments.map((appointment) => (
        <li key={appointment.id}>
          <Link className="group__link" to={`/cases/${appointment.caseId}?tab=schedule`}>
            <span className="group__main">
              <span className="group__title">業主到場：{appointment.title}</span>
              <span className="muted">
                {appointment.caseName}・{appointmentWhen(appointment)}
                {appointment.place && `・${appointment.place}`}
              </span>
            </span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default AppointmentList
