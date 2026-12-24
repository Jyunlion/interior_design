import { type ReactNode, type RefObject, useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.ts'
import { crewShiftApi } from '../../api/crewShift.ts'
import type { CrewShiftPlan, CrewShiftVisit, WorkCalendar } from '../../api/types.ts'
import { shortRange } from '../../lib/crewDateChange.ts'
import type { ShiftTarget } from '../../lib/crewShift.ts'
import { daysText } from '../../lib/scheduleBoard.ts'
import { formatDay, formatDayRange } from '../../lib/schedule.ts'
import { keepShiftNotice, type ShiftNotice } from '../../lib/shiftNotices.ts'
import { shiftReason, shiftWords } from '../../lib/shiftWords.ts'
import { skippedText } from '../../lib/skippedDays.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { crewCalendar } from '../../lib/workCalendar.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import ShiftMisfits from './ShiftMisfits.tsx'

type Props = { target: ShiftTarget; today: string; typing: RefObject<HTMLElement | null>; onShifted: (notice: ShiftNotice) => void }

type Finish = { on: string | null; reason: string }

const usualReason = ({ moved, workCalendar }: CrewShiftPlan) => shiftReason(moved, workCalendar)

const whoOf = ({ trade, crewName }: Pick<CrewShiftVisit, 'trade' | 'crewName'>) => [trade, crewName].filter(Boolean).join('・')

function ShiftPlan({ target: { visit, dates, crewName, edited }, today, typing, onShifted }: Props) {
  const [picked, setPicked] = useState<number[]>()
  const [attempt, setAttempt] = useState(0)
  const [plan, setPlan] = useState<CrewShiftPlan | null>(null)
  const [finish, setFinish] = useState<Finish | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const fields = useFieldError<'finishOn' | 'reason'>()
  const preview = useLoaded(`shift:${visit.id}:${attempt}:${picked?.join(',') ?? 'all'}`, () => crewShiftApi.preview(visit.id, { ...dates, crewName, sundayWork: edited?.sundayWork, picked }))
  if (preview.value && preview.value !== plan) {
    setPlan(preview.value)
  }

  useUnsavedEdit({ dirty: plan !== null && finish !== null && (finish.on !== null || finish.reason !== usualReason(plan)), what: '新的完工日', element: typing, notSent: true })

  if (!plan) {
    return preview.phase === 'failed' ? <LoadRetryNotice text={preview.error} onRetry={preview.reload} /> : <p className="muted">正在算新的日期…</p>
  }

  const chosen = picked ?? plan.later.filter((later) => later.picked).map(({ id }) => id)
  const isPicked = ({ id }: CrewShiftVisit) => chosen.includes(id)
  const settling = preview.phase !== 'ready'
  const after = plan.later.filter(({ alongside }) => !alongside)
  const alongside = plan.later.filter((later) => later.alongside)
  const finishOn = finish?.on ?? plan.lastEndsOn
  const late = plan.finishOn !== '' && plan.lastEndsOn > plan.finishOn

  function toggle({ id }: CrewShiftVisit) {
    setError('')
    setPicked(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id])
  }

  async function save(current: CrewShiftPlan) {
    const moving = late ? finish : null
    if (moving && (!finishOn || finishOn === current.finishOn)) {
      fields.fail('finishOn', '請選新的完工日')
      return
    }
    if (moving && !moving.reason.trim()) {
      fields.fail('reason', '請寫調整原因，會記進工期調整紀錄')
      return
    }
    setSaving(true)
    setError('')
    try {
      const result = await crewShiftApi.apply(visit.id, {
        startsOn: dates.startsOn,
        endsOn: dates.endsOn || dates.startsOn,
        picked: chosen,
        version: current.version,
        finishOn: moving ? finishOn : '',
        finishReason: moving?.reason.trim() ?? '',
        visit: edited ?? null,
      })
      const notice = { ...result, caseId: current.caseId, caseName: current.caseName, savedAt: Date.now(), appointments: current.appointments, deliveries: current.deliveries, sent: [], reason: usualReason(current), ...(current.finishOn && { late: late && !moving }) }
      keepShiftNotice(notice)
      onShifted(notice)
    } catch (failure) {
      setError(errorMessage(failure))
      if (failure instanceof ApiError && failure.code === 'wrong_state') {
        setPicked(undefined)
        setAttempt((count) => count + 1)
      }
      setSaving(false)
    }
  }

  const row = (later: CrewShiftVisit) => <ShiftRow key={later.id} visit={later} calendar={plan.workCalendar} picked={isPicked(later)} disabled={saving} onToggle={() => toggle(later)} />

  return (
    <>
      <p className="visit-sheet__site">{plan.caseName}</p>
      <section className="shift-first" aria-label="先改這一組">
        <p className="shift-first__who">
          <strong>{whoOf(plan.moved)}</strong>
          <span className="shift-first__days">{shiftWords(plan.workCalendar, plan.moved)}</span>
        </p>
        <DateMove visit={plan.moved} calendar={plan.workCalendar} />
        <Clashes visit={plan.moved} />
      </section>
      {after.length > 0 && <ShiftGroup title="後面的">{after.map(row)}</ShiftGroup>}
      {alongside.length > 0 && <ShiftGroup title="同時進行">{alongside.map(row)}</ShiftGroup>}
      <ShiftMisfits appointments={plan.appointments} deliveries={plan.deliveries} />
      {plan.finishOn && (
        <section ref={typing} className="shift-finish stack" aria-label="預計完工">
          <p>
            <strong>預計完工 {formatDay(plan.finishOn)}</strong>
            <span className={late ? 'text-danger' : 'muted'}>{late ? `最後一組做到 ${formatDay(plan.lastEndsOn)}` : `來得及，最後一組做到 ${formatDay(plan.lastEndsOn)}`}</span>
          </p>
          {late && (
            <>
              <div className="segmented segmented--4" role="group" aria-label="完工日要不要改">
                <Choice active={finish === null} onClick={() => setFinish(null)}>
                  先不改
                </Choice>
                <Choice active={finish !== null} onClick={() => setFinish(finish ?? { on: null, reason: usualReason(plan) })}>
                  一起改完工日
                </Choice>
              </div>
              {finish && (
                <>
                  <label className="field">
                    <span>新的完工日</span>
                    <input
                      className="input"
                      type="date"
                      min={today}
                      value={finishOn}
                      {...fields.control('finishOn')}
                      onChange={(event) => {
                        setFinish({ ...finish, on: event.target.value })
                        fields.clear('finishOn')
                      }}
                    />
                    <ErrorText id={fields.errorId('finishOn')} message={fields.message('finishOn')} />
                  </label>
                  <label className="field">
                    <span>調整原因（必填）</span>
                    <textarea
                      className="input"
                      rows={2}
                      maxLength={500}
                      value={finish.reason}
                      {...fields.control('reason')}
                      onChange={(event) => {
                        setFinish({ ...finish, reason: event.target.value })
                        fields.clear('reason')
                      }}
                    />
                    <ErrorText id={fields.errorId('reason')} message={fields.message('reason')} />
                    <span className="hint">業主的進度連結也看得到。</span>
                  </label>
                </>
              )}
            </>
          )}
        </section>
      )}
      <div className="shift-foot">
        <ErrorText message={error} />
        {preview.phase === 'failed' && <LoadRetryNotice text={preview.error} onRetry={preview.reload} />}
        <button type="button" className="button button--primary button--block" disabled={saving || settling} aria-busy={saving || preview.phase === 'loading'} onClick={() => void save(plan)}>
          {saving || preview.phase === 'loading' ? '處理中…' : `改 ${chosen.length + 1} 組的日期`}
        </button>
      </div>
    </>
  )
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className={`segmented__option${active ? ' segmented__option--active' : ''}`} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  )
}

function ShiftGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="shift-group" aria-label={title}>
      <h3>{title}</h3>
      <ul className="group">{children}</ul>
    </section>
  )
}

function DateMove({ visit: { from, to, sundayWork }, calendar }: { visit: CrewShiftVisit; calendar: WorkCalendar }) {
  const skipped = skippedText(crewCalendar(calendar, sundayWork), from, to)
  return (
    <span className="shift-dates">
      <s>
        <span className="visually-hidden">原本 </span>
        {shortRange(from)}
      </s>
      <span>
        <span aria-hidden="true">→ </span>
        <span className="visually-hidden">改到 </span>
        <strong>{formatDayRange(to.startsOn, to.endsOn)}</strong>
      </span>
      {skipped && <span className="shift-dates__why">{skipped}</span>}
    </span>
  )
}

function Clashes({ visit: { clashes } }: { visit: CrewShiftVisit }) {
  return clashes.map((clash) => (
    <span key={clash.caseId} className="text-danger">
      撞期：{daysText(clash.days, (startsOn, endsOn) => shortRange({ startsOn, endsOn }))} 也排在{clash.caseName}
    </span>
  ))
}

function ShiftRow({ visit, calendar, picked, disabled, onToggle }: { visit: CrewShiftVisit; calendar: WorkCalendar; picked: boolean; disabled: boolean; onToggle: () => void }) {
  const moves = picked && visit.picked
  return (
    <li>
      <label className={`shift-row${picked ? '' : ' shift-row--stays'}`}>
        <input type="checkbox" checked={picked} disabled={disabled || visit.asked} aria-label={whoOf(visit)} onChange={onToggle} />
        <span className="shift-row__main">
          <span className="shift-row__who">
            <span className="group__title">{whoOf(visit)}</span>
            {moves && visit.confirmed && <span className="shift-row__aside">要重新確認</span>}
          </span>
          {moves ? <DateMove visit={visit} calendar={calendar} /> : <span className="muted">{formatDayRange(visit.from.startsOn, visit.from.endsOn)}{picked ? '' : '，不動'}</span>}
          {visit.asked && <span className="text-warning">師傅要求改期，先回覆他</span>}
          {moves && <Clashes visit={visit} />}
          {!picked && visit.overlaps.length > 0 && <span className="text-warning">進場時{visit.overlaps.join('、')}還沒做完</span>}
        </span>
      </label>
    </li>
  )
}

export default ShiftPlan
