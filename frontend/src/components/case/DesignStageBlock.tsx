import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Case, DesignStage } from '../../api/types.ts'
import { bookedLater, type DesignStepTarget, designStepTarget, isSettledStep, nextStepLabel, nextStepText, noNextStepText } from '../../lib/designStage.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import '../../styles/design-stage.css'

type Props = { caseData: Case; stage: DesignStage; onShowTab: (tab: string) => void; onReturn: () => void }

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

function DesignStageBlock({ caseData, stage, onShowTab, onReturn }: Props) {
  const settled = stage.steps.filter(isSettledStep).length
  const next = stage.steps.find(({ key }) => key === stage.next)
  const booked = bookedLater(stage)
  const refresh = useLatestCallback(onReturn)

  useEffect(() => {
    const returned = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', returned)
    return () => document.removeEventListener('visibilitychange', returned)
  }, [refresh])

  if (stage.dismissed) {
    return null
  }
  return (
    <section className="design-stage" aria-label="設計階段">
      <div className="design-stage__bar" role="img" aria-label={`設計階段 ${settled}/${stage.steps.length}`}>
        {stage.steps.map((step) => (
          <span key={step.key} className={`design-stage__part${isSettledStep(step) ? ' design-stage__part--settled' : step.key === stage.next ? ' design-stage__part--next' : ''}`} />
        ))}
      </div>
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
          {stage.building && nextStepLabel(stage)}
          {noNextStepText(stage)}
        </p>
      )}
      {booked && (
        <OpenStep target={designStepTarget(caseData.id, booked)} className="design-stage__booked" onShowTab={onShowTab}>
          <span>已約：{nextStepText(booked, stage.intakeAnswered)}</span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </OpenStep>
      )}
    </section>
  )
}

export default DesignStageBlock
