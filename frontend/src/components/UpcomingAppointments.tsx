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
  return (
    <section className="stack" aria-label="今天業主到場">
      <h2 className="section-title">
        今天業主到場 <span className="muted">{appointments.length} 個</span>
      </h2>
      <AppointmentList appointments={appointments} />
    </section>
  )
}

export default UpcomingAppointments
