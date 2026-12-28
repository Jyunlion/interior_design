import { useEffect, useRef, useState } from 'react'
import type { PayoutBoard, PayoutPayee } from '../../api/types.ts'
import { formatMoney, formatNearDate } from '../../lib/format.ts'
import { dueInTime, dueText, itemText, payeeDueText, payWhen, sumOfItems, whatFor } from '../../lib/payouts.ts'
import Money from '../Money.tsx'

type Props = { payee: PayoutPayee; board: PayoutBoard; picked: ReadonlySet<number>; onPick: (ids: number[], chosen: boolean) => void }

function dueTone(due: string | undefined, today: string): string {
  return due && due < today ? 'text-danger' : due === today ? 'text-warning' : 'muted'
}

function PayeePick({ payee, board, picked, onPick }: Props) {
  const { name, items, bankAccount } = payee
  const { today } = board
  const box = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const inTime = dueInTime(payee, board)
  const usual = inTime.length > 0 ? inTime : items
  const chosen = items.filter(({ expenseId }) => picked.has(expenseId))
  const counted = chosen.length > 0 ? chosen : usual
  const partly = chosen.length > 0 && usual.some(({ expenseId }) => !picked.has(expenseId))
  const waitsLonger = items.length - inTime.length
  const due = payWhen(items, board) === 'later' ? undefined : usual.map(({ dueOn }) => dueOn ?? '').sort()[0]

  useEffect(() => {
    if (box.current) {
      box.current.indeterminate = partly
    }
  }, [partly])

  return (
    <li className="payee-pick">
      <label className="payee-pick__head">
        <input
          ref={box}
          type="checkbox"
          aria-label={`${name} ${formatMoney(sumOfItems(counted))}`}
          checked={chosen.length > 0}
          onChange={() => (chosen.length > 0 ? onPick(items.map(({ expenseId }) => expenseId), false) : onPick(usual.map(({ expenseId }) => expenseId), true))}
        />
        <span className="payee-pick__who">
          <span className="group__title">{name}</span>
          <span className="muted">{whatFor(counted)}</span>
          <span className={dueTone(due, today)}>{payeeDueText(usual, today)}</span>
          {!bankAccount && <span className="payee-pick__missing">還沒有帳號，轉帳時再補</span>}
        </span>
        <Money amount={sumOfItems(counted)} className={chosen.length > 0 ? undefined : 'payee-pick__off'} />
      </label>
      {items.length > 1 && (
        <>
          <button type="button" className="payee-pick__more" aria-expanded={open} aria-label={`${open ? '收起' : '看每一筆'}：${name}`} onClick={() => setOpen(!open)}>
            {open ? '收起' : '看每一筆'}
            {!open && inTime.length > 0 && waitsLonger > 0 && `，另有 ${waitsLonger} 筆還沒到期`} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
          </button>
          {open && (
            <ul className="payee-pick__items">
              {items.map((item) => (
                <li key={item.expenseId}>
                  <label>
                    <input type="checkbox" checked={picked.has(item.expenseId)} onChange={(event) => onPick([item.expenseId], event.target.checked)} />
                    <span>
                      {itemText(item)}
                      <span className={dueTone(item.dueOn, today)}>
                        {formatNearDate(item.spentOn)} 記，{dueText(item.dueOn, today)}
                      </span>
                    </span>
                    <Money amount={item.amount} />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  )
}

export default PayeePick
