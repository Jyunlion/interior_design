import type { PlanPin, PlanPinKind } from '../../api/types.ts'
import { kindCounts } from '../../lib/planPins.ts'
import PlanMark from './PlanMark.tsx'

type Props = { marks: PlanPin[]; hidden: PlanPinKind[]; onToggle: (kind: PlanPinKind) => void }

function PlanLayers({ marks, hidden, onToggle }: Props) {
  const counts = kindCounts(marks)
  if (counts.length < 2) {
    return null
  }
  return (
    <div className="plan-layers" role="group" aria-label="顯示哪些圖釘">
      {counts.map(({ kind, label, count }) => (
        <button key={kind} type="button" className="plan-layer" aria-pressed={!hidden.includes(kind)} onClick={() => onToggle(kind)}>
          <PlanMark kind={kind} />
          {label} {count}
        </button>
      ))}
    </div>
  )
}

export default PlanLayers
