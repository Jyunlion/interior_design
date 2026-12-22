import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { Appointment } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import AppointmentList from './AppointmentList.tsx'

function UpcomingAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const today = todayInTaipei()

  useEffect(() => {
    api
      .listAppointments(today, today)
      .then(setAppointments)
      .catch(() => setAppointments([]))
  }, [today])

  if (appointments.length === 0) {
    return null
  }
  const title = appointments.some((appointment) => appointment.intakeId) ? '今天和客人見面' : '今天業主到場'
  return (
    <section className="stack" aria-label={title}>
      <h2 className="section-title">
        {title} <span className="muted">{appointments.length} 個</span>
      </h2>
      <AppointmentList appointments={appointments} />
    </section>
  )
}

export default UpcomingAppointments
