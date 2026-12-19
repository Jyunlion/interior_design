import type { FinishChange } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import FinishChangeList from '../FinishChangeList.tsx'

function FinishChangeSummary({ changes, finishOn }: { changes: FinishChange[]; finishOn?: string }) {
  if (changes.length === 0) {
    return null
  }
  const current = finishOn || changes[changes.length - 1].toOn
  const label = current ? `預計完工 ${formatPlanDay(current)}` : '預計完工日未定'
  return (
    <details className="stack">
      <summary>
        {label}（改過 {changes.length} 次）
      </summary>
      <FinishChangeList changes={changes} />
    </details>
  )
}

export default FinishChangeSummary
