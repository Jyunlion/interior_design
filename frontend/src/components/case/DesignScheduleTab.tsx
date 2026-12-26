import { type FormEvent, useCallback, useEffect, useState } from 'react'
import type { Case, DesignSchedule, DesignStep } from '../../api/types.ts'
import {
  agreedBasisText,
  agreedEndText,
  changeSeenText,
  clientVisibleSteps,
  designerStepDate,
  designScheduleMessage,
  designStepProofLabels,
  isOpenStep,
  laterOpenSteps,
  overdueSteps,
  pastAgreedEnd,
  plannedAfterMove,
  suggestedSteps,
} from '../../lib/designSchedule.ts'
import { todayInTaipei } from '../../lib/format.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import DesignStepForm from './DesignStepForm.tsx'
import { type RowKey, useRowEditors } from '../../lib/useRowEditors.ts'
import RowEditor from '../RowEditor.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import '../../styles/design-schedule.css'
import { casePageApi } from '../../api/casePage.ts'
import { casesApi } from '../../api/cases.ts'
import { designStepsApi } from '../../api/designSteps.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { caseData: Case; onChanged?: () => void }

type RunSteps = (action: () => Promise<DesignSchedule>, row?: RowKey) => Promise<boolean>

function StartForm({ startOn: suggested, promisedDays, busy, onStart }: { startOn: string; promisedDays?: number; busy: boolean; onStart: (startOn: string) => void }) {
  const [startOn, setStartOn] = useState(suggested)
  const { form } = useKeepTyping({ value: startOn, what: '設計時程的開始日期' })

  function submit(event: FormEvent) {
    event.preventDefault()
    onStart(startOn)
  }

  return (
    <form ref={form} className="card design-start" onSubmit={submit}>
      <p>從丈量到簽約共 6 步，{promisedDays ? `設計照委託單寫的 ${promisedDays} 天排` : '日期照這個案子的工作日往後排'}，排好再逐步微調。業主在進度連結看得到，就不用一直問「圖什麼時候好」。</p>
      <label className="field">
        開始日期（丈量日）
        <input className="input" type="date" value={startOn} required onChange={(e) => setStartOn(e.target.value)} />
      </label>
      <button type="submit" className="button button--primary" disabled={busy || !startOn}>
        排好設計時程
      </button>
    </form>
  )
}

function SuggestedDone({ steps, busy, onConfirm }: { steps: DesignStep[]; busy: boolean; onConfirm: () => void }) {
  return (
    <section className="notice design-suggest" aria-label="可能已完成的步驟">
      <p>這些步驟看起來做完了：</p>
      <ul>
        {steps.map((step) => (
          <li key={step.id}>
            {step.name}
            {step.proof && <span className="muted">（{designStepProofLabels[step.proof]}）</span>}
          </li>
        ))}
      </ul>
      <button type="button" className="button button--secondary button--small" disabled={busy} onClick={onConfirm}>
        {steps.length > 1 ? `${steps.length} 步都標為完成` : '標為完成'}
      </button>
    </section>
  )
}

function StepRow({ step, today, busy, onDone, onEdit }: { step: DesignStep; today: string; busy: boolean; onDone: (done: boolean) => void; onEdit: () => void }) {
  const late = !step.doneAt && step.dueOn < today
  const seen = changeSeenText(step)
  return (
    <div className={`design-step${step.doneAt ? ' design-step--done' : ''}`}>
      <label className="design-step__check">
        <input type="checkbox" checked={step.doneAt !== null} disabled={busy} aria-label={`${step.name}已完成`} onChange={(e) => onDone(e.target.checked)} />
      </label>
      <button type="button" className="design-step__open" onClick={onEdit}>
        <span className="group__main">
          <span className="design-step__name">{step.name}</span>
          <span className={late ? 'text-danger' : 'muted'}>{designerStepDate(step, today)}</span>
          {seen && <span className={step.unseenChangeFrom ? 'design-step__seen text-warning' : 'design-step__seen'}>{seen}</span>}
        </span>
        <span className="design-step__edit">修改</span>
      </button>
    </div>
  )
}

function SkippedRow({ step, busy, onRestore }: { step: DesignStep; busy: boolean; onRestore: () => void }) {
  return (
    <div className="design-step design-step--skipped">
      <span className="group__main">
        <span className="design-step__name">{step.name}</span>
        <span className="muted">不需要</span>
      </span>
      <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={`恢復${step.name}`} onClick={onRestore}>
        恢復
      </button>
    </div>
  )
}

function AgreedEndNote({ schedule }: { schedule: DesignSchedule }) {
  const last = pastAgreedEnd(schedule.steps, schedule.agreedEnd)
  if (!last || !schedule.agreedEnd) {
    return null
  }
  return (
    <div className="notice notice--warning design-agreed" role="note">
      <p>{agreedEndText(last, schedule.agreedEnd)}</p>
      <p className="design-agreed__basis">{agreedBasisText(schedule.agreedEnd)}</p>
    </div>
  )
}

function startedText(accepted: boolean, started: boolean, openCount: number): string {
  if (accepted) {
    return '已經驗收，業主不再看到設計時程，也不會再提醒你。'
  }
  if (!started) {
    return openCount > 0
      ? '業主已經簽約，進度連結只列還沒做完的步驟，也會繼續提醒你。做完就勾選，用不到的點開按「不需要」。'
      : '業主已經簽約，設計步驟都處理完了，進度連結不再列設計步驟。'
  }
  return openCount > 0
    ? '已經開工，沒做完的步驟仍會顯示在業主的施工進度下方，也會繼續提醒你。做完就勾選，用不到的點開按「不需要」。'
    : '已經開工，設計步驟都處理完了，業主的進度連結只看施工進度。'
}

function ShareSchedule({ caseData, schedule, today, onToken, onError }: { caseData: Case; schedule: DesignSchedule; today: string; onToken: (token: string) => void; onError: (failure: unknown) => void }) {
  const [open, setOpen] = useState(false)
  const late = overdueSteps(clientVisibleSteps(schedule), today).length
  const pastEnd = pastAgreedEnd(schedule.steps, schedule.agreedEnd)

  async function prepare() {
    try {
      onToken(schedule.progressToken || (await casePageApi.progressLink(caseData.id)).token)
      setOpen(true)
    } catch (failure) {
      onError(failure)
    }
  }

  if (!open) {
    return (
      <ActionBar>
        <button type="button" className="button button--primary" onClick={() => void prepare()}>
          傳設計時程給業主
        </button>
      </ActionBar>
    )
  }
  return (
    <ShareActions
      reveal
      token={schedule.progressToken}
      title="把時程和進度連結傳給業主"
      message={designScheduleMessage(caseData, schedule, today, schedule.progressToken)}
      extra={
        <>
          {late > 0 && <p className="text-warning">有 {late} 步已經過了日期，建議先改好日期再傳。</p>}
          {pastEnd && schedule.agreedEnd && <p className="text-warning">{agreedEndText(pastEnd, schedule.agreedEnd)}</p>}
        </>
      }
      onShared={() => void casesApi.recordShareLinkSent(schedule.progressToken).catch(() => undefined)}
    />
  )
}

function DesignScheduleTab({ caseData, onChanged }: Props) {
  const [schedule, setSchedule] = useState<DesignSchedule | null>(null)
  const rows = useRowEditors()
  const [removed, setRemoved] = useState<DesignStep | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const caseId = caseData.id
  const today = todayInTaipei()

  const load = useCallback(() => {
    casePageApi
      .getDesignSchedule(caseId)
      .then(setSchedule)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(load, [load])

  const run: RunSteps = async (action, row) => {
    setBusy(true)
    setError('')
    try {
      setSchedule(await action())
      if (row !== undefined) {
        rows.close(row)
      }
      setRemoved(null)
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function remove(step: DesignStep) {
    if (await run(() => designStepsApi.remove(step.id), step.id)) {
      setRemoved(step)
    }
  }

  if (!schedule) {
    return error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>
  }

  const { steps } = schedule
  const suggested = suggestedSteps(steps)
  const accepted = Boolean(caseData.acceptedAt)
  const openCount = steps.filter(isOpenStep).length
  const canShare = steps.length > 0 && !accepted && clientVisibleSteps(schedule).length > 0
  const lastDay = steps.at(-1)?.dueOn ?? schedule.startOn
  const agreedEnd = accepted ? undefined : schedule.agreedEnd

  function lateAfterMove(step: DesignStep, dueOn: string, shiftLater: boolean) {
    const last = pastAgreedEnd(plannedAfterMove(steps, caseData.workCalendar, step.id, dueOn, shiftLater), agreedEnd)
    const alreadyLate = pastAgreedEnd(steps, agreedEnd)?.dueOn ?? ''
    return (
      last &&
      agreedEnd &&
      last.dueOn > alreadyLate && (
        <p className="text-warning" role="status">
          {shiftLater ? '一起順延的話，' : '改成這天的話，'}
          {agreedEndText(last, agreedEnd)}
        </p>
      )
    )
  }

  const addForm = (
    <DesignStepForm
      name=""
      dueOn={lastDay < today ? today : lastDay}
      submitLabel="加入步驟"
      isNew
      busy={busy}
      onSubmit={({ name, dueOn }) => run(() => designStepsApi.add(caseId, { name, dueOn, kind: '', done: false }), 'new')}
      onCancel={() => rows.close('new')}
    />
  )

  return (
    <section className="stack" aria-label="設計時程">
      <ErrorText message={error} reveal />
      {removed && (
        <div className="notice notice--action" role="status">
          <span>已刪除「{removed.name}」</span>
          <button
            type="button"
            className="button button--quiet button--small"
            disabled={busy}
            onClick={() => void run(() => designStepsApi.add(caseId, { name: removed.name, dueOn: removed.dueOn, kind: removed.kind, done: removed.doneAt !== null }))}
          >
            復原
          </button>
        </div>
      )}
      {steps.length === 0 && <StartForm startOn={schedule.startOn} promisedDays={schedule.promisedDays} busy={busy} onStart={(startOn) => void run(() => designStepsApi.start(caseId, startOn))} />}
      {steps.length > 0 && (schedule.started || schedule.signed) && <p className="notice">{startedText(accepted, schedule.started, openCount)}</p>}
      {!accepted && <AgreedEndNote schedule={schedule} />}
      {suggested.length > 0 && <SuggestedDone steps={suggested} busy={busy} onConfirm={() => void run(() => designStepsApi.setDone(caseId, suggested.map((step) => step.id), true))} />}
      {steps.length > 0 && (
        <ul className="group">
          {steps.map((step) => (
            <li key={step.id}>
              {rows.isOpen(step.id) ? (
                <RowEditor rows={rows} row={step.id}>
                  <DesignStepForm
                    name={step.name}
                    dueOn={step.dueOn}
                    laterCount={laterOpenSteps(steps, step.id).length}
                    submitLabel="儲存"
                    busy={busy}
                    onSubmit={(input) => run(() => designStepsApi.update(step.id, input), step.id)}
                    onCancel={() => rows.close(step.id)}
                    datePreview={(dueOn, shiftLater) => lateAfterMove(step, dueOn, shiftLater)}
                    onDelete={() => void remove(step)}
                    onSkip={isOpenStep(step) ? () => void run(() => designStepsApi.skip(step.id, true), step.id) : undefined}
                  />
                </RowEditor>
              ) : step.skippedAt ? (
                <SkippedRow step={step} busy={busy} onRestore={() => void run(() => designStepsApi.skip(step.id, false))} />
              ) : (
                <StepRow step={step} today={today} busy={busy} onDone={(done) => void run(() => designStepsApi.setDone(caseId, [step.id], done))} onEdit={() => rows.open(step.id)} />
              )}
            </li>
          ))}
          {rows.isOpen('new') && (
            <li>
              <RowEditor rows={rows} row="new">
                {addForm}
              </RowEditor>
            </li>
          )}
        </ul>
      )}
      {steps.length > 0 && !rows.isOpen('new') && (
        <button type="button" className="button button--quiet button--small design-add" onClick={() => rows.open('new')}>
          ＋ 新增步驟
        </button>
      )}
      {canShare && !rows.anyOpen && (
        <ShareSchedule
          caseData={caseData}
          schedule={schedule}
          today={today}
          onToken={(progressToken) => setSchedule({ ...schedule, progressToken })}
          onError={(failure) => setError(errorMessage(failure))}
        />
      )}
    </section>
  )
}

export default DesignScheduleTab
