import { useEffect, useRef, useState } from 'react'
import type { Expense } from '../../api/types.ts'
import { focusIsLost } from '../../lib/focus.ts'
import { formatMoney, formatNearDate, todayInTaipei } from '../../lib/format.ts'
import '../../styles/money-owed.css'

type Props = { expense: Expense; paidOn: string; onUndo: () => Promise<boolean>; onNotify: () => void; onClose: () => void }

function PaidNotice({ expense, paidOn, onUndo, onNotify, onClose }: Props) {
  const [undoing, setUndoing] = useState(false)
  const undoButton = useRef<HTMLButtonElement>(null)
  const what = `${expense.payee} ${formatMoney(expense.amount)}`

  useEffect(() => {
    if (focusIsLost()) {
      undoButton.current?.focus({ preventScroll: true })
    }
  }, [])

  async function undo() {
    setUndoing(true)
    if (!(await onUndo())) {
      setUndoing(false)
    }
  }

  return (
    <aside className="money-kept money-kept--above-bar" aria-label="剛付的款">
      <span className="group__main" role="status">
        <strong>✓ 已付 {formatMoney(expense.amount)}</strong>
        <span className="money-kept__what">{expense.payee}・{paidOn === todayInTaipei() ? '今天' : formatNearDate(paidOn)}</span>
      </span>
      <button ref={undoButton} type="button" className="money-kept__action" aria-label={`復原付款：${what}`} disabled={undoing} onClick={() => void undo()}>
        復原
      </button>
      <button type="button" className="money-kept__action" aria-label={`通知對方：${what}`} onClick={onNotify}>
        通知對方
      </button>
      <button type="button" className="money-kept__close" aria-label="關閉剛付的款" onClick={onClose}>
        ✕
      </button>
    </aside>
  )
}

export default PaidNotice
