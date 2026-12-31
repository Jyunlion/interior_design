import { useState } from 'react'
import type { Appointment } from '../api/types.ts'
import { appointmentReplyMessage, appointmentWhen, replyStatusText } from '../lib/appointments.ts'
import { lineShareUrl } from '../lib/share.ts'
import AwayWarning from './AwayWarning.tsx'
import ErrorText from './ErrorText.tsx'
import { casePageApi } from '../api/casePage.ts'
import { visitsApi } from '../api/visits.ts'
import { ApiError, errorMessage } from '../api/request.ts'

type Props = {
  appointment: Appointment
  onResolved: (appointment: Appointment) => void
}

function AppointmentReplyActions({ appointment: given, onResolved }: Props) {
  const [reread, setReread] = useState<{ given: Appointment; appointment: Appointment } | null>(null)
  const newer = reread?.given === given ? reread.appointment : null
  const appointment = newer ?? given
  const [accepted, setAccepted] = useState<Appointment | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reply = appointment.reply

  async function showCurrent() {
    const { appointments } = await casePageApi.listCaseAppointments(appointment.caseId)
    const current = appointments.find(({ id }) => id === appointment.id)
    if (current) {
      setReread({ given, appointment: current })
      onResolved(current)
    }
  }

  async function resolve(accept: boolean) {
    if (!reply) {
      return
    }
    setBusy(true)
    try {
      const updated = await visitsApi.resolveAppointmentReschedule(appointment.id, accept, { startsOn: reply.startsOn, startsAt: reply.startsAt })
      setError('')
      if (accept) {
        setAccepted(updated)
      }
      onResolved(updated)
    } catch (failure) {
      setError(errorMessage(failure))
      if (failure instanceof ApiError && failure.status === 409) {
        await showCurrent().catch(() => undefined)
      }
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
    return <ErrorText message={error} />
  }
  return (
    <div className="appointment__actions">
      {newer && (
        <p className="appointment__reply appointment__reply--reschedule">
          業主 {reply.by} {replyStatusText(reply)}
        </p>
      )}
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
