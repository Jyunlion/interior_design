import type { PaymentAdjustment } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'

type Props = { amount: number; share: string; adjustments: PaymentAdjustment[] | undefined }

function InstallmentSum({ amount, share, adjustments = [] }: Props) {
  if (adjustments.length === 0) {
    return null
  }
  const agreed = amount - adjustments.reduce((sum, change) => sum + change.amount, 0)
  return (
    <ul className="stage-sum" aria-label="金額怎麼來的">
      {agreed !== 0 && (
        <li>
          <span>原本{share && ` ${share}`}</span> <span className="money">{formatMoney(agreed)}</span>
        </li>
      )}
      {adjustments.map((change, index) => (
        <li key={`${change.changeOrderId}-${index}`}>
          <span>
            變更單 #{change.changeOrderNumber} {change.changeOrderTitle}
          </span>{' '}
          <span className="money">
            {change.amount > 0 ? '+' : ''}
            {formatMoney(change.amount)}
          </span>
        </li>
      ))}
    </ul>
  )
}

export default InstallmentSum
