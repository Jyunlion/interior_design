import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import { formatDateTime, todayInTaipei } from '../../lib/format.ts'
import { applyReasonChip, initialRescheduleStart, isUnchanged, missingReason, overlapWarning, pickedReason, rescheduleReasons } from '../../lib/crewReschedule.ts'
import { formatDayRange } from '../../lib/schedule.ts'
import ErrorText from '../ErrorText.tsx'
import { useSignerName } from '../../lib/signerName.ts'

const maxReasonLength = 300

type Props = {
  token: string
  crew: ShareCrew
  onUpdated: (view: ShareView) => void
}

function CrewReschedule({ token, crew, onUpdated }: Props) {
  const [open, setOpen] = useState(false)
  const [name, setName, rememberName] = useSignerName()
  const [startsOn, setStartsOn] = useState(() => initialRescheduleStart(crew, todayInTaipei()))
  const [endsOn, setEndsOn] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (crew.doneAt) {
    return null
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!startsOn) {
      setError('請選擇可以進場的新日期')
      return
    }
    if (isUnchanged(crew, startsOn, endsOn)) {
      setError('請改成新的進場日期')
      return
    }
    if (missingReason(reason)) {
      setError('請寫無法如期進場的原因')
      return
    }
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      onUpdated(
        await api.requestCrewReschedule(token, {
          name: name.trim(),
          startsOn,
          endsOn,
          reason: reason.trim(),
        }),
      )
      rememberName(name)
      setOpen(false)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const warning = overlapWarning(crew, startsOn, endsOn)
  const picked = pickedReason(reason)

  if (!open) {
    return (
      <button type="button" className="button button--secondary button--block no-print" onClick={() => setOpen(true)}>
        {crew.reschedule ? '改提其他日期' : '無法如期進場'}
      </button>
    )
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit} aria-label="無法如期進場">
      <h2>無法如期進場</h2>
      <p className="hint">填好可以來的日期和原因，設計師會收到，不用另外打電話。</p>
      <div className="grid-2">
        <label className="field">
          <span>可以進場的日期</span>
          <input className="input" type="date" min={todayInTaipei()} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </label>
        <label className="field">
          <span>完成日（選填）</span>
          <input className="input" type="date" min={startsOn || todayInTaipei()} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </label>
      </div>
      {warning && (
        <p className="notice notice--warning" role="status">
          {warning}
        </p>
      )}
      <fieldset className="field reschedule-reasons">
        <legend>原因</legend>
        <div className="chip-row">
          {rescheduleReasons.map((label) => (
            <button
              key={label}
              type="button"
              className={`chip-link${picked === label ? ' chip-link--active' : ''}`}
              aria-pressed={picked === label}
              onClick={() => setReason(applyReasonChip(reason, label))}
            >
              {label}
            </button>
          ))}
        </div>
        <textarea
          className="input"
          rows={3}
          maxLength={maxReasonLength}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-label="原因說明"
          placeholder="例：前一個工地延誤，週三才能過去"
        />
      </fieldset>
      <label className="field">
        <span>您的姓名</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setOpen(false)}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          送出改期需求
        </button>
      </div>
    </form>
  )
}

export function RescheduleNotice({ crew }: { crew: ShareCrew }) {
  if (!crew.reschedule || crew.doneAt) {
    return null
  }
  return (
    <section className="notice notice--warning stack" aria-label="改期需求">
      <p>
        {crew.reschedule.by} 已於 {formatDateTime(crew.reschedule.requestedAt)} 要求改到{' '}
        <strong>{formatDayRange(crew.reschedule.startsOn, crew.reschedule.endsOn)}</strong>
        ，等設計師回覆。
      </p>
      <p className="pre-wrap">原因：{crew.reschedule.reason}</p>
    </section>
  )
}

export default CrewReschedule
