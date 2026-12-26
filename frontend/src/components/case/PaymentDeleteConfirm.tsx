import { useState, type FormEvent } from 'react'
import type { MilestonePayment, PaymentMilestone } from '../../api/types.ts'
import { formatDate, formatMoney } from '../../lib/format.ts'
import { maxPaymentDeleteReasonLength, paymentDeleteEffects } from '../../lib/payments.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { paymentsApi } from '../../api/payments.ts'
import { errorMessage } from '../../api/request.ts'

type Props = {
  milestone: PaymentMilestone
  payment: MilestonePayment
  onDeleted: (milestone: PaymentMilestone) => void
  onCancel: () => void
  onError: (message: string) => void
}

function PaymentDeleteConfirm({ milestone, payment, onDeleted, onCancel, onError }: Props) {
  const [reason, setReason] = useState('')
  const [deleting, setDeleting] = useState(false)
  const { form } = useKeepTyping({ value: reason, what: '刪除收款的原因' })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setDeleting(true)
    try {
      const updated = await paymentsApi.deletePaymentRecord(payment.id, reason.trim())
      onError('')
      onDeleted(updated)
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <form ref={form} className="payment-delete stack" aria-label="刪除這筆收款" onSubmit={handleSubmit}>
      <strong>
        刪除 {formatDate(payment.paidOn)} 收的 {formatMoney(payment.amount)}？
      </strong>
      <ul className="payment-delete__effects">
        {paymentDeleteEffects(milestone, payment).map((effect) => (
          <li key={effect}>{effect}</li>
        ))}
      </ul>
      <span className="hint">刪除後再用「記錄收款」補上正確的金額與日期。</span>
      <input
        className="input"
        aria-label="刪除原因"
        maxLength={maxPaymentDeleteReasonLength}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="原因（選填），例：金額打錯"
      />
      <div className="button-row">
        <button type="submit" className="button button--danger button--small" disabled={deleting}>
          確認刪除
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

export default PaymentDeleteConfirm
