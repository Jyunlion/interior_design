import type { AppointmentReply } from '../api/types.ts'
import { appointmentReplyState } from '../lib/appointments.ts'

const badgeClass = { ok: 'badge--confirmed', reschedule: 'badge--overdue', none: 'badge--attention' }

function AppointmentReplyBadge({ reply }: { reply: AppointmentReply | null }) {
  const state = appointmentReplyState(reply)
  return <span className={`badge ${badgeClass[state.tone]}`}>{state.label}</span>
}

export default AppointmentReplyBadge
