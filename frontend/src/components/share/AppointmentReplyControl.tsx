import { useState, type FormEvent } from 'react'
import type { AppointmentReplyStatus, ShareAppointment } from '../../api/types.ts'
import { appointmentWhen, maxReplyMessageLength, replyDateChips, replyStatusText, type ReplyTime } from '../../lib/appointments.ts'
import { awayOn } from '../../lib/awayDays.ts'
import { formatDayRange } from '../../lib/dateText.ts'
import { missingNameError, useSignerField, type SignerField } from '../../lib/signerName.ts'
import { seenContent, useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { errorMessage } from '../../api/request.ts'

type ControlProps = UpdateProps & { appointment: ShareAppointment; today: string; onSent?: (text: string) => void; sent?: string }

function sentReplyText(appointment: ShareAppointment, status: AppointmentReplyStatus, asked: ReplyTime): string {
  return status === 'ok' ? `已告訴設計師：${appointmentWhen(appointment)} ${appointment.title}，您可以到。` : `已告訴設計師您想改時間。${waitingText(asked)}`
}

function waitingText(asked: ReplyTime): string {
  return `等設計師確認 ${appointmentWhen(asked)}`
}

function AppointmentReplyControl({ token, appointment, today, onUpdated, onSent, sent }: ControlProps) {
  const signer = useSignerField()
  const { name } = signer
  const reloadWhenChanged = useReloadWhenChanged()
  const [changing, setChanging] = useState(false)
  const [signing, setSigning] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const moving = Boolean(appointment.moving)
  const reply = moving && appointment.reply?.status === 'ok' ? null : appointment.reply
  const rescheduling = reply?.status === 'reschedule'
  const agreed = appointment.agreed && !reply && !moving

  async function send(status: AppointmentReplyStatus, startsOn = '', startsAt = '', message = ''): Promise<boolean> {
    if (!name.trim()) {
      setError(missingNameError(signer))
      return false
    }
    setBusy(true)
    try {
      signer.remember(name)
      const view = await shareApi.replyAppointment(token, appointment.id, { name: name.trim(), status, startsOn, startsAt, message, seen: seenContent(appointment.fingerprint) })
      onSent?.(sentReplyText(appointment, status, { startsOn, startsAt }))
      onUpdated(view)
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
        signer={signer}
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

  if (signing) {
    return (
      <form
        className="stack onsite__reply no-print"
        aria-label={`可以到：${appointment.title}`}
        onSubmit={async (event) => {
          event.preventDefault()
          if (await send('ok')) {
            setSigning(false)
          }
        }}
      >
        <SignerNameField field={signer} focused />
        <ErrorText message={error} />
        <div className="button-row button-row--split">
          <button
            type="button"
            className="button button--secondary button--small"
            disabled={busy}
            onClick={() => {
              setSigning(false)
              setError('')
            }}
          >
            取消
          </button>
          <button type="submit" className="button button--primary button--small" disabled={busy}>
            送出，可以到
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="stack onsite__reply no-print">
      {reply && (
        <p className={`onsite__status onsite__status--${reply.status}`} role="status">
          {sent || (rescheduling ? waitingText(reply) : replyStatusText(reply))}
          {reply.message && <span className="muted">「{reply.message}」</span>}
        </p>
      )}
      {moving && !reply && (
        <p className="onsite__status onsite__status--reschedule" role="status">
          這個時間要改，設計師會再跟您約
        </p>
      )}
      {agreed && (
        <p className="onsite__status onsite__status--ok" role="status">
          已經約好這個時間
        </p>
      )}
      <div className="button-row button-row--split">
        {reply?.status !== 'ok' && !agreed && !moving && (
          <button type="button" className={`button button--small ${rescheduling ? 'button--secondary' : 'button--primary'}`} disabled={busy} onClick={() => (signer.editing ? setSigning(true) : void send('ok'))}>
            {rescheduling ? `${appointmentWhen(appointment)} 也可以到` : '可以到'}
          </button>
        )}
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => setChanging(true)}>
          {rescheduling ? '改提其他時間' : moving ? '告訴設計師哪天方便' : '想改時間'}
        </button>
      </div>
      <ErrorText message={error} />
    </div>
  )
}

type FormProps = {
  appointment: ShareAppointment
  today: string
  signer: SignerField
  busy: boolean
  error: string
  onCancel: () => void
  onSubmit: (startsOn: string, startsAt: string, message: string) => Promise<void>
}

function RescheduleForm({ appointment, today, signer, busy, error, onCancel, onSubmit }: FormProps) {
  const previous = appointment.reply?.status === 'reschedule' ? appointment.reply : null
  const [startsOn, setStartsOn] = useState(previous?.startsOn ?? '')
  const [startsAt, setStartsAt] = useState(previous?.startsAt ?? '')
  const [message, setMessage] = useState(previous?.message ?? '')
  const [missing, setMissing] = useState('')
  const away = awayOn(appointment.daysAway, startsOn)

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
        {replyDateChips(appointment, today).filter(({ value }) => !awayOn(appointment.daysAway, value)).map((chip) => (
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
      {away && (
        <p className="notice notice--warning" role="status">
          設計師 {formatDayRange(away.startsOn, away.endsOn)}不在，請改選別天。只有這天方便也可以送出，設計師會再跟您說。
        </p>
      )}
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
      <SignerNameField field={signer} />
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

export default AppointmentReplyControl
