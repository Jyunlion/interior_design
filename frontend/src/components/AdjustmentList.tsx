import type { PaymentAdjustment } from '../api/types.ts'
import { formatMoney } from '../lib/format.ts'

function AdjustmentList({ adjustments }: { adjustments: PaymentAdjustment[] | undefined }) {
  if (!adjustments || adjustments.length === 0) {
    return null
  }
  return (
    <ul className="adjustments">
      {adjustments.map((adjustment, index) => (
        <li key={`${adjustment.changeOrderId}-${index}`}>
          含變更單 #{adjustment.changeOrderNumber} {adjustment.changeOrderTitle}{' '}
          <span className="money">{adjustment.amount > 0 ? '+' : ''}{formatMoney(adjustment.amount)}</span>
        </li>
      ))}
    </ul>
  )
}

export default AdjustmentList
