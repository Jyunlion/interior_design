import type { ProgressStage } from '../../api/types.ts'
import { stageCheckingLine, stageHeadline, stageNextLine, stagePercentLine } from '../../lib/progressStage.ts'

type Props = { stage: ProgressStage; note?: string; countdown?: string; className?: string }

function StageCard({ stage, note, countdown, className = '' }: Props) {
  const next = stageNextLine(stage) || note
  const checking = stageCheckingLine(stage)
  const percent = stagePercentLine(stage)
  return (
    <section className={`stage-card ${className}`.trim()} aria-label="工程階段">
      {countdown && <p className="stage-card__countdown">{countdown}</p>}
      <p className="stage-card__headline">{stageHeadline(stage)}</p>
      {next && <p>{next}</p>}
      {checking && <p className="muted">{checking}</p>}
      {percent && (
        <div className="stage-card__progress">
          <span
            className="stage-card__track"
            role="progressbar"
            aria-label="完成比例"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={stage.percent}
          >
            <span className="stage-card__fill" style={{ width: `${stage.percent}%` }} />
          </span>
          <span className="stage-card__percent">{percent}</span>
        </div>
      )}
    </section>
  )
}

export default StageCard
