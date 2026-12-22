import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { api, designStepsApi, errorMessage } from '../../api/client.ts'
import type { Case, DesignSchedule, DesignStep } from '../../api/types.ts'
import {
  designerStepDate,
  designScheduleMessage,
  designStepProofLabels,
  laterOpenSteps,
  overdueSteps,
  suggestedSteps,
} from '../../lib/designSchedule.ts'
import { todayInTaipei } from '../../lib/format.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import DesignStepForm from './DesignStepForm.tsx'
import '../../styles/design-schedule.css'

type Props = { caseData: Case; onChanged?: () => void }

type RunSteps = (action: () => Promise<DesignSchedule>) => Promise<boolean>

function StartForm({ startOn: suggested, busy, onStart }: { startOn: string; busy: boolean; onStart: (startOn: string) => void }) {
  const [startOn, setStartOn] = useState(suggested)

  function submit(event: FormEvent) {
    event.preventDefault()
    onStart(startOn)
  }

  return (
    <form className="card design-start" onSubmit={submit}>
      <p>從丈量到簽約共 6 步，日期照這個案子的工作日往後排，排好再逐步微調。業主在進度連結看得到，就不用一直問「圖什麼時候好」。</p>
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
  return (
    <div className={`design-step${step.doneAt ? ' design-step--done' : ''}`}>
      <label className="design-step__check">
        <input type="checkbox" checked={step.doneAt !== null} disabled={busy} aria-label={`${step.name}已完成`} onChange={(e) => onDone(e.target.checked)} />
      </label>
      <button type="button" className="design-step__open" onClick={onEdit}>
        <span className="group__main">
          <span className="design-step__name">{step.name}</span>
          <span className={late ? 'text-danger' : 'muted'}>{designerStepDate(step, today)}</span>
        </span>
        <span className="design-step__edit">修改</span>
      </button>
    </div>
  )
}

function ShareSchedule({ caseData, schedule, today, onToken, onError }: { caseData: Case; schedule: DesignSchedule; today: string; onToken: (token: string) => void; onError: (failure: unknown) => void }) {
  const [open, setOpen] = useState(false)
  const late = overdueSteps(schedule.steps, today).length

  async function prepare() {
    try {
      onToken(schedule.progressToken || (await api.progressLink(caseData.id)).token)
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
      token={schedule.progressToken}
      title="把時程和進度連結傳給業主"
      message={designScheduleMessage(caseData, schedule.steps, today)}
      extra={late > 0 && <p className="text-warning">有 {late} 步已經過了日期，建議先改好日期再傳。</p>}
      onShared={() => void api.recordShareLinkSent(schedule.progressToken).catch(() => undefined)}
    />
  )
}

function DesignScheduleTab({ caseData, onChanged }: Props) {
  const [schedule, setSchedule] = useState<DesignSchedule | null>(null)
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [removed, setRemoved] = useState<DesignStep | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const caseId = caseData.id
  const today = todayInTaipei()

  const load = useCallback(() => {
    designStepsApi
      .schedule(caseId)
      .then(setSchedule)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(load, [load])

  const run: RunSteps = async (action) => {
    setBusy(true)
    try {
      setSchedule(await action())
      setError('')
      setEditing(null)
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
    if (await run(() => designStepsApi.remove(step.id))) {
      setRemoved(step)
    }
  }

  if (!schedule) {
    return error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>
  }

  const { steps } = schedule
  const suggested = suggestedSteps(steps)
  const lastDay = steps.at(-1)?.dueOn ?? schedule.startOn
  const addForm = (
    <DesignStepForm
      name=""
      dueOn={lastDay < today ? today : lastDay}
      submitLabel="加入步驟"
      busy={busy}
      onSubmit={({ name, dueOn }) => void run(() => designStepsApi.add(caseId, { name, dueOn, kind: '', done: false }))}
      onCancel={() => setEditing(null)}
    />
  )

  return (
    <section className="stack" aria-label="設計時程">
      <ErrorText message={error} />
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
      {steps.length === 0 && <StartForm startOn={schedule.startOn} busy={busy} onStart={(startOn) => void run(() => designStepsApi.start(caseId, startOn))} />}
      {steps.length > 0 && schedule.started && <p className="notice">已經開工，業主的進度連結改看施工進度，不再顯示設計時程。</p>}
      {suggested.length > 0 && <SuggestedDone steps={suggested} busy={busy} onConfirm={() => void run(() => designStepsApi.setDone(caseId, suggested.map((step) => step.id), true))} />}
      {steps.length > 0 && (
        <ul className="group">
          {steps.map((step) => (
            <li key={step.id}>
              {editing === step.id ? (
                <DesignStepForm
                  name={step.name}
                  dueOn={step.dueOn}
                  laterCount={laterOpenSteps(steps, step.id).length}
                  submitLabel="儲存"
                  busy={busy}
                  onSubmit={(input) => void run(() => designStepsApi.update(step.id, input))}
                  onCancel={() => setEditing(null)}
                  onDelete={() => void remove(step)}
                />
              ) : (
                <StepRow step={step} today={today} busy={busy} onDone={(done) => void run(() => designStepsApi.setDone(caseId, [step.id], done))} onEdit={() => setEditing(step.id)} />
              )}
            </li>
          ))}
          {editing === 'new' && <li>{addForm}</li>}
        </ul>
      )}
      {steps.length > 0 && editing !== 'new' && (
        <button type="button" className="button button--quiet button--small design-add" onClick={() => setEditing('new')}>
          ＋ 新增步驟
        </button>
      )}
      {steps.length > 0 && !schedule.started && editing === null && (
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
