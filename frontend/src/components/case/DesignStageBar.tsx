import type { DesignStage } from '../../api/types.ts'
import { isSkippedStep } from '../../lib/designStage.ts'
import '../../styles/design-stage.css'

function DesignStageBar({ stage: { steps, next } }: { stage: DesignStage }) {
  const skipped = steps.filter(isSkippedStep).length
  return (
    <span className="design-stage__bar" role="img" aria-label={`設計階段 ${steps.filter(({ state }) => state === 'done').length}/${steps.length}${skipped > 0 ? `，跳過 ${skipped} 步` : ''}`}>
      {steps.map((step) => (
        <span key={step.key} className={`design-stage__part${step.state === 'done' ? ' design-stage__part--settled' : isSkippedStep(step) ? ' design-stage__part--skipped' : step.key === next ? ' design-stage__part--next' : ''}`} />
      ))}
    </span>
  )
}

export default DesignStageBar
