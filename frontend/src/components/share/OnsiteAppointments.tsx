import { useState, type FormEvent } from 'react'
import { api, appointmentCalendarUrl, errorMessage } from '../../api/client.ts'
import type { AppointmentReplyStatus, ShareAppointment } from '../../api/types.ts'
import {
  appointmentDayLabel,
  appointmentWhen,
  maxReplyMessageLength,
  replyDateChips,
  replyStatusText,
  upcomingAppointments,
} from '../../lib/appointments.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { maxSignerNameLength, useSignerName } from '../../lib/signerName.ts'
import { seenContent, useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import AddToCalendarLink from './AddToCalendarLink.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { appointments: ShareAppointment[] }

function OnsiteAppointments({ token, appointments, onUpdated }: Props) {
  const today = todayInTaipei()
  const upcoming = upcomingAppointments(appointments, today)
  if (upcoming.length === 0) {
    return null
  }
  return (
    <section className="onsite stack" aria-label="需要您到場">
      <h2>需要您到場</h2>
      <ul className="group">
        {upcoming.map((appointment) => {
          const dayLabel = appointmentDayLabel(appointment.startsOn, today)
          return (
            <li key={appointment.id} className="group__item onsite__item">
              <span className="onsite__when">
                {dayLabel && <span className="badge badge--requested">{dayLabel}</span>}
                {appointmentWhen(appointment)}
              </span>
              <span className="group__title">{appointment.title}</span>
              <span className="muted">地點：{appointment.place || '案場'}</span>
              {appointment.note && <span className="muted">{appointment.note}</span>}
              <AddToCalendarLink href={appointmentCalendarUrl(token, appointment.id)} label={`把「${appointment.title}」加入行事曆`} />
              <AppointmentReplyControl token={token} appointment={appointment} today={today} onUpdated={onUpdated} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type ControlProps = UpdateProps & { appointment: ShareAppointment; today: string }

function AppointmentReplyControl({ token, appointment, today, onUpdated }: ControlProps) {
  const [name, setName, rememberName] = useSignerName(appointment.reply?.by)
  const reloadWhenChanged = useReloadWhenChanged()
  const [changing, setChanging] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reply = appointment.reply
  const agreed = appointment.agreed && !reply

  async function send(status: AppointmentReplyStatus, startsOn = '', startsAt = '', message = ''): Promise<boolean> {
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return false
    }
    setBusy(true)
    try {
      rememberName(name)
      onUpdated(await api.replyAppointment(token, appointment.id, { name: name.trim(), status, startsOn, startsAt, message, seen: seenContent(appointment.fingerprint) }))
      setError('')
      return true
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? '' : errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  if (changing) {
    return (
      <RescheduleForm
        appointment={appointment}
        today={today}
        name={name}
        onName={setName}
        busy={busy}
        error={error}
        onCancel={() => {
          setChanging(false)
          setError('')
        }}
        onSubmit={async (startsOn, startsAt, message) => {
          if (await send('reschedule', startsOn, startsAt, message)) {
            setChanging(false)
          }
        }}
      />
    )
  }

  return (
    <div className="stack onsite__reply no-print">
      {reply && (
        <p className={`onsite__status onsite__status--${reply.status}`} role="status">
          {replyStatusText(reply)}
          {reply.message && <span className="muted">「{reply.message}」</span>}
          {reply.status === 'reschedule' && <span className="muted">設計師確認後會跟您說</span>}
        </p>
      )}
      {agreed && (
        <p className="onsite__status onsite__status--ok" role="status">
          已經約好這個時間
        </p>
      )}
      {!reply && !agreed && (
        <label className="field">
          <span>您的姓名</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
        </label>
      )}
      <div className="button-row button-row--split">
        {reply?.status !== 'ok' && !agreed && (
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => send('ok')}>
            可以到
          </button>
        )}
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => setChanging(true)}>
          {reply?.status === 'reschedule' ? '改提其他時間' : '想改時間'}
        </button>
      </div>
      <ErrorText message={error} />
    </div>
  )
}

type FormProps = {
  appointment: ShareAppointment
  today: string
  name: string
  onName: (name: string) => void
  busy: boolean
  error: string
  onCancel: () => void
  onSubmit: (startsOn: string, startsAt: string, message: string) => Promise<void>
}

function RescheduleForm({ appointment, today, name, onName, busy, error, onCancel, onSubmit }: FormProps) {
  const previous = appointment.reply?.status === 'reschedule' ? appointment.reply : null
  const [startsOn, setStartsOn] = useState(previous?.startsOn ?? '')
  const [startsAt, setStartsAt] = useState(previous?.startsAt ?? '')
  const [message, setMessage] = useState(previous?.message ?? '')
  const [missing, setMissing] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!startsOn) {
      setMissing('請選擇想改的日期')
      return
    }
    setMissing('')
    await onSubmit(startsOn, startsAt, message.trim())
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit} aria-label={`想改時間：${appointment.title}`}>
      <p className="hint">設計師確認後會再跟您說。</p>
      <div className="chip-row" role="group" aria-label="快速選日期">
        {replyDateChips(appointment, today).map((chip) => (
          <button
            key={chip.label}
            type="button"
            className={`chip-link${startsOn === chip.value ? ' chip-link--active' : ''}`}
            aria-pressed={startsOn === chip.value}
            onClick={() => setStartsOn(chip.value)}
          >
            {chip.label}
          </button>
        ))}
      </div>
      <div className="grid-2">
        <label className="field">
          <span>想改的日期</span>
          <input className="input" type="date" min={today} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </label>
        <label className="field">
          <span>時間（選填）</span>
          <input className="input" type="time" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>想說的話（選填）</span>
        <input
          className="input"
          maxLength={maxReplyMessageLength}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="例：那天要上班，週末比較方便"
        />
      </label>
      <label className="field">
        <span>您的姓名</span>
        <input className="input" value={name} onChange={(e) => onName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
      </label>
      <ErrorText message={missing || error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          送出想改的時間
        </button>
      </div>
    </form>
  )
}

export default OnsiteAppointments
