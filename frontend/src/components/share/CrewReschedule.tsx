import { useState, type FormEvent } from 'react'
import type { ShareCrew } from '../../api/types.ts'
import { formatDateTime, todayInTaipei } from '../../lib/format.ts'
import { applyReasonChip, initialRescheduleStart, isUnchanged, latestReschedule, missingReason, nextWorkable, nobodyWorks, overlapWarning, pickedReason, rescheduleReasons, type WorkableDay } from '../../lib/crewReschedule.ts'
import { laterDays, quickDays } from '../../lib/quickDays.ts'
import { pastLastDay } from '../../lib/crewFocus.ts'
import ErrorText from '../ErrorText.tsx'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import QuickDays from './QuickDays.tsx'
import SignerNameField from './SignerNameField.tsx'
import { crewShareApi } from '../../api/crewShare.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay, slashDate } from '../../lib/dateText.ts'
import type { Updated } from './updateProps.ts'
import DayRangeText from './DayRangeText.tsx'

const maxReasonLength = 300

const lateStartWords = { title: '無法如期進場', endsOn: '完成日（選填）', unchanged: '請改成新的進場日期', noReason: '請寫無法如期進場的原因', example: '例：前一個工地延誤，週三才能過去' }
const moreDaysWords = { title: '還沒做完，要多幾天', endsOn: '哪一天做得完', unchanged: '請選哪一天做得完', noReason: '請寫還沒做完的原因', example: '例：磁磚晚到，剩浴室還沒貼' }

function OffDayNotice({ off, field, onPick }: { off: WorkableDay; field: string; onPick: (day: string) => void }) {
  return (
    <div className="notice notice--warning stack" role="status">
      <p>{off.text}</p>
      <button type="button" className="button button--secondary" onClick={() => onPick(off.day)}>
        {field}改成 {formatDay(off.day)}
      </button>
    </div>
  )
}

type Props = {
  token: string
  crew: ShareCrew
  onUpdated: Updated
}

function CrewReschedule({ token, crew, onUpdated }: Props) {
  const [open, setOpen] = useState(false)
  const signer = useSignerField()
  const name = signer.name
  const today = todayInTaipei()
  const late = pastLastDay(crew, today)
  const latest = latestReschedule(crew, today)
  const words = late ? moreDaysWords : lateStartWords
  const [startsOn, setStartsOn] = useState(() => (late ? crew.startsOn : initialRescheduleStart(crew, today)))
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
    if (startsOn > latest || endsOn > latest) {
      setError(`日期最晚只能選到 ${slashDate(latest)}，請再確認年份`)
      return
    }
    if (nobodyWorks(crew, startsOn, endsOn)) {
      setError('這段期間都不能施工，請改選可以施工的日子')
      return
    }
    if (isUnchanged(crew, startsOn, endsOn)) {
      setError(words.unchanged)
      return
    }
    if (missingReason(reason)) {
      setError(words.noReason)
      return
    }
    if (!name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      onUpdated(
        await crewShareApi.requestCrewReschedule(token, {
          name: name.trim(),
          startsOn,
          endsOn,
          reason: reason.trim(),
        }),
        '✓ 已告訴設計師，等回覆',
      )
      signer.remember(name)
      setOpen(false)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const start = startsOn > latest ? '' : startsOn
  const end = endsOn > latest ? '' : endsOn
  const warning = overlapWarning(crew, start, end)
  const startOff = late ? null : nextWorkable(crew, start, '進場')
  const endOff = nextWorkable(crew, end, '施工')

  function moveStart(day: string) {
    setStartsOn(day)
    if (endsOn < day) {
      setEndsOn('')
    }
  }
  const picked = pickedReason(reason)
  const choices = quickDays(laterDays(crew, today), today).filter(({ day }) => day <= latest)

  if (!open) {
    return (
      <button type="button" className="button button--secondary button--block no-print" onClick={() => setOpen(true)}>
        {crew.reschedule ? '改提其他日期' : words.title}
      </button>
    )
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit} aria-label={words.title}>
      <h2>{words.title}</h2>
      <QuickDays days={choices} plannedOn={crew.startsOn} today={today} picked={late ? endsOn : startsOn} onPick={late ? setEndsOn : moveStart} />
      <div className={late ? undefined : 'grid-2'}>
        {!late && (
          <label className="field">
            <span>可以進場的日期</span>
            <input className="input" type="date" min={today} max={latest} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </label>
        )}
        <label className="field">
          <span>{words.endsOn}</span>
          <input className="input" type="date" min={late ? today : startsOn || today} max={latest} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </label>
      </div>
      {startOff && <OffDayNotice off={startOff} field="進場日" onPick={moveStart} />}
      {endOff && endsOn !== startsOn && <OffDayNotice off={endOff} field={late ? '做完日' : '完成日'} onPick={setEndsOn} />}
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
          placeholder={words.example}
        />
      </fieldset>
      <SignerNameField field={signer} />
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
        <strong><DayRangeText startsOn={crew.reschedule.startsOn} endsOn={crew.reschedule.endsOn} /></strong>
        ，等設計師回覆。
      </p>
      {crew.reschedule.pickedStartsOn && <p>你選的 {formatDay(crew.reschedule.pickedStartsOn)}不能施工，改從 {formatDay(crew.reschedule.startsOn)}進場。</p>}
      <p className="pre-wrap">原因：{crew.reschedule.reason}</p>
    </section>
  )
}

export default CrewReschedule
