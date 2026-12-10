import type { FinishChange } from '../api/types.ts'
import { formatDate } from '../lib/format.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'

function FinishChangeList({ changes }: { changes: FinishChange[] }) {
  return (
    <ul className="group">
      {changes.map((change) => (
        <li key={change.id} className="group__item">
          <div className="row">
            <span className="group__title">
              {formatPlanDay(change.fromOn)} → {change.toOn ? formatPlanDay(change.toOn) : '未定'}
            </span>
            <span className="muted">{formatDate(change.changedAt)} 調整</span>
          </div>
          <p className="pre-wrap">{change.reason}</p>
        </li>
      ))}
    </ul>
  )
}

export default FinishChangeList
