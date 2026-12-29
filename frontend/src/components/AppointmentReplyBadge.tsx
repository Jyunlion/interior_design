import type { Appointment } from '../api/types.ts'
import { appointmentReplyState } from '../lib/appointments.ts'

const badgeClass = { ok: 'badge--confirmed', reschedule: 'badge--overdue', none: 'badge--attention', waiting: '' }

function AppointmentReplyBadge({ appointment }: { appointment: Pick<Appointment, 'reply' | 'agreed' | 'moving' | 'sentAt' | 'sendUnknown' | 'seenAt'> }) {
  const state = appointmentReplyState(appointment)
  return <span className={`badge ${badgeClass[state.tone]}`.trim()}>{state.label}</span>
}

export default AppointmentReplyBadge
