import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { ShiftedAppointment, ShiftedDelivery } from '../../api/types.ts'
import { appointmentName, deliveryName, deliveryNowText, tradeNowText } from '../../lib/crewShift.ts'
import { materialOrdersAnchor } from '../../lib/casePlaces.ts'
import { caseVisitsPath } from '../../lib/agendaPath.ts'

type Props = { appointments: ShiftedAppointment[]; deliveries: ShiftedDelivery[]; caseId?: number }

function ShiftMisfits({ appointments, deliveries, caseId }: Props) {
  if (appointments.length + deliveries.length === 0) {
    return null
  }
  return (
    <section className="shift-group" aria-label="要另外改時間">
      <h3>要另外改時間</h3>
      <ul className="group shift-misfits">
        {appointments.map((appointment) => (
          <Misfit key={`appointment-${appointment.id}`} to={caseId && caseVisitsPath(caseId)} name={appointmentName(appointment)}>
            {tradeNowText(appointment.now)}
          </Misfit>
        ))}
        {deliveries.map((delivery) => (
          <Misfit key={`delivery-${delivery.id}`} to={caseId && `/cases/${caseId}?tab=selections#${materialOrdersAnchor}`} name={deliveryName(delivery)}>
            {deliveryNowText(delivery)}
          </Misfit>
        ))}
      </ul>
    </section>
  )
}

function Misfit({ to, name, children }: { to?: string | 0; name: string; children: ReactNode }) {
  const text = (
    <span className="group__main">
      <span className="group__title">{name}</span>
      <span className="muted">{children}</span>
    </span>
  )
  return (
    <li>
      {to ? (
        <Link className="group__link" to={to}>
          {text}
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </Link>
      ) : (
        <div className="group__link">{text}</div>
      )}
    </li>
  )
}

export default ShiftMisfits
