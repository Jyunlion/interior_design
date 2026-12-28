import { useRef, useState } from 'react'
import type { MilestonePayment, PaymentMethod, PaymentMilestone } from '../../api/types.ts'
import { formatDate, formatMoney } from '../../lib/format.ts'
import { useReceiptNoInput } from '../../lib/receiptNo.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import PaymentMethodFields from '../PaymentMethodFields.tsx'
import PaymentDeleteConfirm from './PaymentDeleteConfirm.tsx'
import { paymentsApi } from '../../api/payments.ts'
import { errorMessage } from '../../api/request.ts'

type Props = {
  milestone: PaymentMilestone
  payment: MilestonePayment
  onSaved: (milestone: PaymentMilestone) => void
  onCancel: () => void
  onError: (message: string) => void
}

function PaymentRecordEditor({ milestone, payment, onSaved, onCancel, onError }: Props) {
  const [method, setMethod] = useState<PaymentMethod>(payment.method ?? '')
  const [accountLast5, setAccountLast5] = useState(payment.accountLast5 ?? '')
  const receiptNo = useReceiptNoInput(payment.receiptNo)
  const [invoiceNotNeeded, setInvoiceNotNeeded] = useState(payment.invoiceNotNeeded ?? false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const [deleting, setDeleting] = useState(false)

  async function save(): Promise<boolean> {
    const last5 = method === 'transfer' ? accountLast5 : ''
    if (last5 !== '' && last5.length !== 5) {
      setError('帳號末五碼要填 5 個數字，或留空')
      return false
    }
    setSaving(true)
    try {
      const saved = await paymentsApi.updatePaymentRecord(payment.id, { method, accountLast5: last5, receiptNo: receiptNo.normalized, invoiceNotNeeded })
      onError('')
      onSaved(saved)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setSaving(false)
    }
  }

  const changed = method !== (payment.method ?? '') || accountLast5 !== (payment.accountLast5 ?? '') || receiptNo.normalized !== payment.receiptNo || invoiceNotNeeded !== (payment.invoiceNotNeeded ?? false)
  useUnsavedEdit({ dirty: !deleting && changed, what: `${formatDate(payment.paidOn)} 這筆收款`, save, element: panel })

  if (deleting) {
    return <PaymentDeleteConfirm milestone={milestone} payment={payment} onDeleted={onSaved} onCancel={() => setDeleting(false)} onError={onError} />
  }

  return (
    <div ref={panel} className="stack payment-record-editor" role="group" aria-label="修改收款紀錄">
      <p className="hint">
        {formatDate(payment.paidOn)} 收 {formatMoney(payment.amount)}。金額與收款日已在給業主的收據上，不能改。
      </p>
      <PaymentMethodFields method={method} accountLast5={accountLast5} onMethod={setMethod} onAccountLast5={setAccountLast5} />
      <label className="field">
        <span>發票／收據號碼（選填）</span>
        <input className="input" {...receiptNo.inputProps} placeholder="例：AB-12345678" />
      </label>
      {receiptNo.hint && <p className="hint">{receiptNo.hint}</p>}
      <label className="checkbox">
        <input type="checkbox" checked={invoiceNotNeeded} onChange={(e) => setInvoiceNotNeeded(e.target.checked)} />
        這筆不用開發票
      </label>
      <p className="hint">例如代墊款，或已併在另一張發票裡。</p>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={saving} onClick={save}>
          儲存
        </button>
      </div>
      <p className="hint">金額或日期記錯了？</p>
      <button type="button" className="button button--danger-text button--small" onClick={() => setDeleting(true)}>
        刪除這筆收款
      </button>
    </div>
  )
}

export default PaymentRecordEditor
