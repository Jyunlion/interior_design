import type { PaymentMilestone, ShareView, Studio } from '../../api/types.ts'
import { amountInChinese } from '../../lib/chineseAmount.ts'
import { formatDate, unbrokenMoney } from '../../lib/format.ts'
import { installmentLabel } from '../../lib/installments.ts'
import { latestPayment, paymentMethodText } from '../../lib/paymentText.ts'

type Props = { payment: PaymentMilestone; caseInfo: ShareView['case']; studio?: Studio }

function PaymentReceipt({ payment, caseInfo, studio }: Props) {
  const payments = payment.payments ?? []
  const latest = latestPayment(payment)
  const paidOn = latest?.paidOn ?? payment.paidAt
  const method = payments.length === 1 && latest ? paymentMethodText(latest) : ''
  return (
    <section className="card stack receipt" aria-label="收款收據">
      <h2 className="receipt__title">收款收據</h2>
      <p>
        茲收到 {caseInfo.clientName || '業主'}「{caseInfo.name}」{installmentLabel(payment)}
      </p>
      <p className="receipt__amount">新臺幣 {amountInChinese(payment.paidAmount)}</p>
      <p className="muted">（{unbrokenMoney(payment.paidAmount)}）</p>
      <p>收款日期 {formatDate(paidOn)}</p>
      {method && <p>付款方式 {method}</p>}
      {payments.length > 1 && (
        <ul className="payment-history" aria-label="分次收款">
          {payments.map((entry) => (
            <li key={entry.id}>
              {formatDate(entry.paidOn)} 收 {unbrokenMoney(entry.amount)}
              {paymentMethodText(entry) && `・${paymentMethodText(entry)}`}
              {entry.receiptNo && `（發票／收據 ${entry.receiptNo}）`}
            </li>
          ))}
        </ul>
      )}
      {payment.receiptNo && <p>發票／收據號碼 {payment.receiptNo}</p>}
      {studio?.name && (
        <p className="receipt__issuer">
          收款人 {studio.name}
          {studio.taxId && `（統編 ${studio.taxId}）`}
        </p>
      )}
    </section>
  )
}

export default PaymentReceipt
