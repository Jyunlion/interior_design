import { useEffect, useState } from 'react'
import type { PaymentMethod, PaymentMilestone, Receivable } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { readPayment } from '../../lib/payments.ts'
import { useReceiptNoInput } from '../../lib/receiptNo.ts'
import { revealField } from '../../lib/reveal.ts'
import { useSendOnce } from '../../lib/sendOnce.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'
import PaymentMethodFields from '../PaymentMethodFields.tsx'
import { paymentsApi } from '../../api/payments.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { receivable: Receivable; onPaid: (paid: PaymentMilestone) => void; onAlreadySent: () => unknown; onCancel: () => void }

function RecordPayment({ receivable, onPaid, onAlreadySent, onCancel }: Props) {
  const [amount, setAmount] = useState(String(receivable.amount))
  const [paidOn, setPaidOn] = useState(todayInTaipei)
  const [method, setMethod] = useState<PaymentMethod>('transfer')
  const [accountLast5, setAccountLast5] = useState('')
  const receiptNo = useReceiptNoInput('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { sendOnce } = useSendOnce(onAlreadySent)
  const { form, submit } = useKeepTyping({
    value: [amount, paidOn, receiptNo.value, method, accountLast5],
    what: `${receivable.caseName} ${receivable.name}的收款`,
    save,
  })

  useEffect(() => revealField(form.current), [form])

  async function save(): Promise<boolean> {
    const read = readPayment({ amount, paidOn, receiptNo: receiptNo.normalized, method, accountLast5 })
    if ('error' in read) {
      setError(read.error)
      return false
    }
    setBusy(true)
    try {
      onPaid(await sendOnce((key) => paymentsApi.markPaid(receivable.milestoneId, read.input, key)))
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  return (
    <form ref={form} className="stack money-record" tabIndex={-1} aria-label={`${receivable.caseName} ${receivable.name}收款`} onSubmit={submit}>
      <div className="grid-2">
        <MoneyField label="金額" value={amount} onChange={setAmount} />
        <label className="field">
          <span>收款日</span>
          <input className="input" type="date" required value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
        </label>
      </div>
      <MoneyReading text={amount} />
      <PaymentMethodFields method={method} accountLast5={accountLast5} onMethod={setMethod} onAccountLast5={setAccountLast5} />
      <label className="field">
        <span>發票／收據號碼（選填）</span>
        <input className="input" placeholder="之後也能補，例：AB-12345678" {...receiptNo.inputProps} />
      </label>
      {receiptNo.hint && <p className="hint">{receiptNo.hint}</p>}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          確認收款
        </button>
      </div>
    </form>
  )
}

export default RecordPayment
