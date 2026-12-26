import type { DeletedPayment } from '../../api/types.ts'
import { formatNearDate, formatMoney } from '../../lib/format.ts'
import { paymentMethodText } from '../../lib/paymentText.ts'

function DeletedPayments({ payments }: { payments: DeletedPayment[] }) {
  return (
    <details className="payment-deleted">
      <summary>已刪除的收款（{payments.length} 筆）</summary>
      <ul aria-label="已刪除的收款">
        {payments.map((payment) => (
          <li key={payment.id} className="muted">
            <s>
              {formatNearDate(payment.paidOn)} 收 {formatMoney(payment.amount)}
              {payment.receiptNo && `（${payment.receiptNo}）`}
            </s>
            {paymentMethodText(payment) && `・${paymentMethodText(payment)}`}
            {`・${formatNearDate(payment.deletedAt)} 刪除`}
            {payment.reason && `：${payment.reason}`}
          </li>
        ))}
      </ul>
    </details>
  )
}

export default DeletedPayments
