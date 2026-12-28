import type { DesignStage } from '../../api/types.ts'
import { isSettledStep } from '../../lib/designStage.ts'
import '../../styles/design-stage.css'

function DesignStageBar({ stage: { steps, next } }: { stage: DesignStage }) {
  return (
    <span className="design-stage__bar" role="img" aria-label={`設計階段 ${steps.filter(isSettledStep).length}/${steps.length}`}>
      {steps.map((step) => (
        <span key={step.key} className={`design-stage__part${isSettledStep(step) ? ' design-stage__part--settled' : step.key === next ? ' design-stage__part--next' : ''}`} />
      ))}
    </span>
  )
}

export default DesignStageBar
