import { useState } from 'react'
import { paidBatches } from '../lib/expenses.ts'
import type { Payable } from '../api/types.ts'
import { formatNearDate } from '../lib/format.ts'
import Money from './Money.tsx'
import PaymentNotice from './PaymentNotice.tsx'

type Props = { paid: Payable[]; showPayee?: boolean }

function RecentPayouts({ paid, showPayee = true }: Props) {
  const [open, setOpen] = useState('')
  return (
    <ul className="group">
      {paidBatches(paid).map((batch) => {
        const key = `${batch.paidOn}|${batch.payee}`
        return (
          <li key={key} className="group__item stack">
            <div className="row">
              <span className="group__main">
                <span className="group__title">{showPayee ? batch.payee : `${formatNearDate(batch.paidOn)} 付款`}</span>
                <span className="muted">
                  {showPayee && `${formatNearDate(batch.paidOn)} 付款，`}
                  {batch.items.length} 筆
                </span>
              </span>
              <Money amount={batch.total} />
            </div>
            {open === key ? (
              <PaymentNotice batch={batch} onDone={() => setOpen('')} />
            ) : (
              <button type="button" className="button button--line button--small" onClick={() => setOpen(key)}>
                傳付款通知
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export default RecentPayouts
