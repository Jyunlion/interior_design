import { useState } from 'react'
import type { Appointment } from '../api/types.ts'
import { appointmentReplyMessage, appointmentWhen } from '../lib/appointments.ts'
import { lineShareUrl } from '../lib/share.ts'
import AwayWarning from './AwayWarning.tsx'
import ErrorText from './ErrorText.tsx'
import { visitsApi } from '../api/visits.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  appointment: Appointment
  onResolved: (appointment: Appointment) => void
}

function AppointmentReplyActions({ appointment, onResolved }: Props) {
  const [accepted, setAccepted] = useState<Appointment | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reply = appointment.reply

  async function resolve(accept: boolean) {
    setBusy(true)
    try {
      const updated = await visitsApi.resolveAppointmentReschedule(appointment.id, accept)
      setError('')
      if (accept) {
        setAccepted(updated)
      }
      onResolved(updated)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (accepted && reply) {
    return (
      <div className="stack">
        <p className="appointment__reply appointment__reply--ok" role="status">
          已改到 {appointmentWhen(accepted)}
        </p>
        <a
          className="button button--line button--small"
          href={lineShareUrl(appointmentReplyMessage({ name: appointment.caseName }, appointment, reply, true))}
          target="_blank"
          rel="noreferrer"
          onClick={() => void visitsApi.recordAppointmentSent(appointment.id).then(onResolved, () => undefined)}
        >
          LINE 告訴業主已改好
        </a>
      </div>
    )
  }
  if (reply?.status !== 'reschedule') {
    return null
  }
  return (
    <div className="appointment__actions">
      <AwayWarning day={reply.startsOn} />
      <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => resolve(true)}>
        改成這個時間
      </button>
      <a
        className="button button--line button--small"
        href={lineShareUrl(appointmentReplyMessage({ name: appointment.caseName }, appointment, reply, false))}
        target="_blank"
        rel="noreferrer"
      >
        LINE 回覆業主
      </a>
      {!appointment.moving && (
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => resolve(false)}>
          維持原時間
        </button>
      )}
      <ErrorText message={error} />
    </div>
  )
}

export default AppointmentReplyActions
