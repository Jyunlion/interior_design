import type { StudioCostPayment } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import Money from '../Money.tsx'
import StudioCostMonth from '../StudioCostMonth.tsx'

type Props = { cost: StudioCostPayment; today: string; justRecorded: boolean; onSaved: () => void }

function StudioCostMove({ cost, today, justRecorded, onSaved }: Props) {
  const note = cost.amount === 0 ? '，這個月沒付' : cost.amount !== cost.usualAmount ? '，這次金額不同' : ''
  return (
    <details className="studio-cost-move">
      <summary className="group__link">
        <span className="group__main">
          <span className="group__title">{cost.name}</span>
          <span className="muted">
            {formatNearDate(cost.on)}・工作室開銷{note}
            {justRecorded && '，填好之後才記的'}
          </span>
        </span>
        <span className="cash-out">
          −<Money amount={cost.amount} />
        </span>
      </summary>
      <StudioCostMonth costId={cost.costId} due={cost} today={today} onSaved={onSaved} />
    </details>
  )
}

export default StudioCostMove
