import { useState } from 'react'
import type { VendorPayMethod, VendorStatement } from '../../api/types.ts'
import { validPaidOn } from '../../lib/expenses.ts'
import { formatMoney } from '../../lib/format.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { type CheckMath, payMethodLabels, payMethods } from '../../lib/vendorCheck.ts'
import CopyRows from '../payouts/CopyRows.tsx'
import ErrorText from '../ErrorText.tsx'
import PaidOnField from '../PaidOnField.tsx'
import '../../styles/payouts.css'

type Props = { statement: VendorStatement; math: CheckMath; busy: boolean; error: string; onPay: (method: VendorPayMethod, paidOn: string) => void; onClose: () => void }

function PayVendorSheet({ statement, math, busy, error, onPay, onClose }: Props) {
  const [method, setMethod] = useState<VendorPayMethod>('transfer')
  const [paidOn, setPaidOn] = useState(statement.today)
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  const title = `付給${statement.vendor}`
  const cases = new Set(math.payable.map(({ caseId }) => caseId)).size
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} onClick={onClose} />
      <div className="sheet sheet--short vendor-pay" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <div className="segmented" role="group" aria-label="怎麼付">
          {payMethods.map((option) => (
            <button key={option} type="button" className={`segmented__option${method === option ? ' segmented__option--active' : ''}`} aria-pressed={method === option} onClick={() => setMethod(option)}>
              {payMethodLabels[option]}
            </button>
          ))}
        </div>
        <CopyRows account={method === 'transfer' ? statement.bankAccount : null} total={math.sum} />
        <PaidOnField value={paidOn} onChange={setPaidOn} />
        <ErrorText message={error || (validPaidOn(paidOn) ? '' : '付款日不能晚於今天')} />
        <button type="button" className="button button--primary button--block" disabled={busy || !validPaidOn(paidOn)} onClick={() => onPay(method, paidOn)}>
          付好了，{math.payable.length} 筆記成已付
        </button>
        <p className="hint">
          {cases} 案共 {formatMoney(math.sum)}。沒勾的不會動，記完可以復原。
        </p>
      </div>
    </>
  )
}

export default PayVendorSheet
