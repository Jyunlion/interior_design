import type { ProgressStage } from '../../api/types.ts'
import { stageCheckingLine, stageHeadline, stageMeasure, stageNextLine, stagePercentLine } from '../../lib/progressStage.ts'
import StageTape from './StageTape.tsx'

type Props = { stage: ProgressStage; note?: string; countdown?: string; className?: string }

function StageCard({ stage, note, countdown, className = '' }: Props) {
  const next = stageNextLine(stage) || note
  const checking = stageCheckingLine(stage)
  const measured = stageMeasure(stage)
  return (
    <section className={`stage-card ${className}`.trim()} aria-label="工程階段">
      {countdown && <p className="stage-card__countdown">{countdown}</p>}
      <p className="stage-card__headline">{stageHeadline(stage)}</p>
      {next && <p>{next}</p>}
      {checking && <p className="muted">{checking}</p>}
      {measured !== undefined && <StageTape percent={measured} reading={stagePercentLine(stage)} />}
    </section>
  )
}

export default StageCard
