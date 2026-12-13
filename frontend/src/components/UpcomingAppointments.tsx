import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { Appointment } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { addDays } from '../lib/schedule.ts'
import AppointmentList from './AppointmentList.tsx'

function UpcomingAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const today = todayInTaipei()
  const tomorrow = addDays(today, 1)

  useEffect(() => {
    api
      .listAppointments(today, tomorrow)
      .then(setAppointments)
      .catch(() => setAppointments([]))
  }, [today, tomorrow])

  const days = [
    { label: '今天', list: appointments.filter((a) => a.startsOn === today) },
    { label: '明天', list: appointments.filter((a) => a.startsOn === tomorrow) },
  ].filter((day) => day.list.length > 0)
  if (days.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="近兩天業主到場">
      {days.map((day) => (
        <div key={day.label} className="stack">
          <h2 className="section-title">
            {day.label}業主到場 <span className="muted">{day.list.length} 個</span>
          </h2>
          <AppointmentList appointments={day.list} />
        </div>
      ))}
    </section>
  )
}

export default UpcomingAppointments
