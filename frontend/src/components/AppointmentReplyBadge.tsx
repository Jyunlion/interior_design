import type { Appointment } from '../api/types.ts'
import { appointmentReplyState } from '../lib/appointments.ts'

const badgeClass = { ok: 'badge--confirmed', reschedule: 'badge--overdue', none: 'badge--attention' }

function AppointmentReplyBadge({ appointment }: { appointment: Pick<Appointment, 'reply' | 'agreed' | 'moving'> }) {
  const state = appointmentReplyState(appointment)
  return <span className={`badge ${badgeClass[state.tone]}`}>{state.label}</span>
}

export default AppointmentReplyBadge
