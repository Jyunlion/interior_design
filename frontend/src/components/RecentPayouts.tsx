import { useState } from 'react'
import { namesakeText, paidBatches } from '../lib/expenses.ts'
import type { Payable } from '../api/types.ts'
import { formatNearDate } from '../lib/format.ts'
import LaborReceiptLinks from './labor/LaborReceiptLinks.tsx'
import Money from './Money.tsx'
import PaymentNotice from './PaymentNotice.tsx'

type Props = { paid: Payable[]; from: string; showPayee?: boolean }

function RecentPayouts({ paid, from, showPayee = true }: Props) {
  const [open, setOpen] = useState('')
  return (
    <ul className="group">
      {paidBatches(paid).map((batch) => {
        const { key } = batch
        const which = showPayee && namesakeText(batch)
        return (
          <li key={key} className="group__item stack">
            <div className="row">
              <span className="group__main">
                <span className="group__title">{showPayee ? batch.payee : `${formatNearDate(batch.paidOn)} 付款`}</span>
                <span className="muted">
                  {showPayee && `${formatNearDate(batch.paidOn)} 付款，`}
                  {batch.items.length} 筆
                </span>
                {which && <span className="muted">{which}</span>}
              </span>
              <Money amount={batch.total} />
            </div>
            {open === key ? (
              <PaymentNotice batch={batch} onDone={() => setOpen('')} />
            ) : (
              <div className="button-row">
                <button type="button" className="button button--primary button--small" onClick={() => setOpen(key)}>
                  傳付款通知
                </button>
                <LaborReceiptLinks payee={batch.payee} paid={batch.items} from={from} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export default RecentPayouts
