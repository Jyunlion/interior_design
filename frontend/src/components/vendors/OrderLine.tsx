import { useRef, useState } from 'react'
import type { VendorLine, VendorOrder } from '../../api/types.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatAmount, parseMoney } from '../../lib/format.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { lineName, maybeRecorded } from '../../lib/vendorCheck.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyInput from '../MoneyInput.tsx'

type Props = { order: VendorOrder; lines: VendorLine[]; busy: boolean; onArrived: () => void; onRecord: (amount: number) => Promise<boolean> }

function OrderAmount({ order, busy, onRecord }: Pick<Props, 'order' | 'busy' | 'onRecord'>) {
  const [amount, setAmount] = useState('')
  const fields = useFieldError<'amount'>()
  const { ref, ...control } = fields.control('amount')
  const form = useRef<HTMLFormElement>(null)
  const save = useUnsavedEdit({
    dirty: amount !== '',
    element: form,
    what: `「${order.item}」的金額`,
    save: async () => {
      const price = parseMoney(amount)
      if (price === null || price <= 0) {
        fields.fail('amount', '請填這筆多少錢')
        return false
      }
      return onRecord(price)
    },
  })
  return (
    <form
      ref={form}
      className="vendor-order__amount"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <MoneyInput value={amount} aria-label={`${order.item} 帳單上的金額`} placeholder="帳單上的金額" inputRef={ref} {...control} onChange={setAmount} />
      <button type="submit" className="button button--secondary" disabled={busy} aria-label={`記成支出並勾起來：${order.item}`}>
        記成支出並勾起來
      </button>
      <ErrorText id={fields.errorId('amount')} message={fields.message('amount')} />
    </form>
  )
}

function OrderLine({ order, lines, busy, onArrived, onRecord }: Props) {
  const { item, note, caseName, arrivedOn, expectedOn, orderedOn } = order
  const recorded = arrivedOn ? maybeRecorded(lines, order) : undefined
  return (
    <li className="vendor-order">
      <div className="vendor-order__head">
        <span className="vendor-line__day">{monthDay(arrivedOn || orderedOn)}</span>
        <span className="vendor-line__what">
          <strong>{note ? `${item}（${note}）` : item}</strong>
          <span className="muted">
            {caseName}，{arrivedOn ? '到貨了' : `下訂，還沒到貨${expectedOn ? `，預計 ${monthDay(expectedOn)}` : ''}`}
          </span>
          {recorded && (
            <span className="text-warning">
              這案 {monthDay(recorded.spentOn)} 已有「{lineName(recorded)}」{formatAmount(recorded.amount)}，不是同一筆再記
            </span>
          )}
        </span>
        {!arrivedOn && (
          <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={`已到貨：${item}`} onClick={onArrived}>
            已到貨
          </button>
        )}
      </div>
      {arrivedOn && <OrderAmount order={order} busy={busy} onRecord={onRecord} />}
    </li>
  )
}

export default OrderLine
