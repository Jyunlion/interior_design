import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Case, DesignStage } from '../../api/types.ts'
import { bookedLater, designStageStepNames, leftBehind, type DesignStepTarget, designStepTarget, nextStepLabel, nextStepText, noNextStepText } from '../../lib/designStage.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import DesignStageBar from './DesignStageBar.tsx'

type Props = { caseData: Case; stage: DesignStage; onShowTab: (tab: string) => void; onReturn: () => void; leads?: boolean }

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

function LeftBehind({ caseData, stage, onShowTab }: Pick<Props, 'caseData' | 'stage' | 'onShowTab'>) {
  const steps = leftBehind(stage)
  const links = steps.map((step) => (
    <OpenStep key={step.key} target={designStepTarget(caseData.id, step)} className="design-stage__booked" onShowTab={onShowTab}>
      <span>
        {steps.length === 1 && '還沒做：'}
        {nextStepText(step, stage.intakeAnswered)}
      </span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </OpenStep>
  ))
  return steps.length > 1 ? (
    <details className="design-stage__left">
      <summary>還沒做：{steps.map(({ key }) => designStageStepNames[key]).join('、')}</summary>
      {links}
    </details>
  ) : (
    links
  )
}

function DesignStageBlock({ caseData, stage, onShowTab, onReturn, leads = false }: Props) {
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
      <DesignStageBar stage={stage} />
      {next ? (
        <OpenStep target={designStepTarget(caseData.id, next)} className={`design-stage__next${leads ? ' design-stage__next--leads' : ''}`} onShowTab={onShowTab}>
          <span>
            <span className="design-stage__label">{nextStepLabel(stage)}</span>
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
      <LeftBehind caseData={caseData} stage={stage} onShowTab={onShowTab} />
    </section>
  )
}

export default DesignStageBlock
