import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, DesignStage, DesignStageStep } from '../../api/types.ts'
import { bookedLater, type DesignStepTarget, designStageStepNames, designStepStatus, designStepTarget, isSettledStep, nextStepLabel, nextStepText, noNextStepText } from '../../lib/designStage.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import ErrorText from '../ErrorText.tsx'
import '../../styles/design-stage.css'

type Props = { caseData: Case; stage: DesignStage; onShowTab: (tab: string) => void; onChanged: (caseData: Case) => void; onReturn: () => void }

type OpenProps = { target: DesignStepTarget; className: string; onShowTab: (tab: string) => void; children: ReactNode }

function OpenStep({ target, className, onShowTab, children }: OpenProps) {
  return 'to' in target ? (
    <Link className={className} to={target.to}>
      {children}
    </Link>
  ) : (
    <button type="button" className={className} onClick={() => onShowTab(target.tab)}>
      {children}
    </button>
  )
}

function StepRow({ caseId, step, busy, onSkip, onShowTab }: { caseId: number; step: DesignStageStep; busy: boolean; onSkip: (step: DesignStageStep) => void; onShowTab: (tab: string) => void }) {
  const name = designStageStepNames[step.key]
  const skipped = step.state === 'skipped'
  return (
    <li className={`design-stage__step design-stage__step--${step.state}`}>
      <span className="design-stage__mark" aria-hidden="true">
        {step.state === 'done' ? '✓' : ''}
      </span>
      <OpenStep target={designStepTarget(caseId, step)} className="design-stage__open" onShowTab={onShowTab}>
        <span className="design-stage__name">{name}</span>
        <span className="design-stage__status">{designStepStatus(step)}</span>
      </OpenStep>
      {step.skippable && (
        <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={skipped ? `恢復${name}` : `${name}不需要`} onClick={() => onSkip(step)}>
          {skipped ? '恢復' : '不需要'}
        </button>
      )}
    </li>
  )
}

function DesignStageBlock({ caseData, stage, onShowTab, onChanged, onReturn }: Props) {
  const [unfolded, setUnfolded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [asked] = useState(!stage.dismissed)
  const listId = useId()
  const settled = stage.steps.filter(isSettledStep).length
  const next = stage.steps.find(({ key }) => key === stage.next)
  const booked = bookedLater(stage)
  const refresh = useLatestCallback(onReturn)

  useEffect(() => {
    const returned = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', returned)
    return () => document.removeEventListener('visibilitychange', returned)
  }, [refresh])

  async function skip(step: DesignStageStep) {
    setBusy(true)
    try {
      onChanged(await api.setDesignStageSkipped(caseData.id, step.key, step.state !== 'skipped'))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (stage.dismissed && !asked) {
    return null
  }
  return (
    <section className="design-stage" aria-label="設計階段">
      <div className="design-stage__bar" aria-hidden="true">
        {stage.steps.map((step) => (
          <span key={step.key} className={`design-stage__part${isSettledStep(step) ? ' design-stage__part--settled' : step.key === stage.next ? ' design-stage__part--next' : ''}`} />
        ))}
      </div>
      <div className="design-stage__row">
        {next ? (
          <OpenStep target={designStepTarget(caseData.id, next)} className="design-stage__next" onShowTab={onShowTab}>
            <span>
              <span className="muted">{nextStepLabel(stage)}</span>
              <strong>{nextStepText(next, stage.intakeAnswered)}</strong>
            </span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </OpenStep>
        ) : (
          <p className="design-stage__next muted">
            {stage.building && !stage.dismissed && nextStepLabel(stage)}
            {noNextStepText(stage)}
          </p>
        )}
        <button
          type="button"
          className="design-stage__toggle"
          aria-expanded={unfolded}
          aria-controls={unfolded ? listId : undefined}
          aria-label={`設計階段 ${settled}/${stage.steps.length}，全部步驟`}
          onClick={() => setUnfolded(!unfolded)}
        >
          {settled}/{stage.steps.length}
          <span aria-hidden="true">{unfolded ? ' ▴' : ' ▾'}</span>
        </button>
      </div>
      {booked && (
        <OpenStep target={designStepTarget(caseData.id, booked)} className="design-stage__booked" onShowTab={onShowTab}>
          <span>已約：{nextStepText(booked, stage.intakeAnswered)}</span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </OpenStep>
      )}
      <ErrorText message={error} />
      {unfolded && (
        <ol id={listId} className="design-stage__steps">
          {stage.steps.map((step) => (
            <StepRow key={step.key} caseId={caseData.id} step={step} busy={busy} onSkip={(target) => void skip(target)} onShowTab={onShowTab} />
          ))}
        </ol>
      )}
    </section>
  )
}

export default DesignStageBlock
