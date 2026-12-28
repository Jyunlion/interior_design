import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { PaymentMilestone, Receivable } from '../../api/types.ts'
import { focusIsLost } from '../../lib/focus.ts'
import { formatMoney } from '../../lib/format.ts'
import { newestPayment } from '../../lib/payments.ts'
import { paymentsApi } from '../../api/payments.ts'
import { errorMessage } from '../../api/request.ts'
import { installmentPath } from '../../lib/casePlaces.ts'

export type Recorded = { receivable: Receivable; paid: PaymentMilestone }

type Props = { recorded: Recorded; onUndone: () => Promise<void>; onClose: () => void }

function RecordedNotice({ recorded: { receivable, paid }, onUndone, onClose }: Props) {
  const [phase, setPhase] = useState<'recorded' | 'undoing' | 'undone'>('recorded')
  const [error, setError] = useState('')
  const payment = newestPayment(paid)
  const undoButton = useRef<HTMLButtonElement>(null)
  const what = `${receivable.caseName} ${receivable.name}`

  useEffect(() => {
    if (focusIsLost()) {
      undoButton.current?.focus({ preventScroll: true })
    }
  }, [])

  async function undo(paymentId: number) {
    setPhase('undoing')
    try {
      await paymentsApi.deletePaymentRecord(paymentId, '記錯了，馬上復原')
      setError('')
      await onUndone()
      setPhase('undone')
    } catch (failure) {
      setError(errorMessage(failure))
      setPhase('recorded')
    }
  }

  return (
    <aside className="money-kept" aria-label="剛記的收款">
      <span className="group__main" role="status">
        <strong>{phase === 'undone' ? '已復原，這筆收款沒有記' : `✓ 已收 ${formatMoney(payment?.amount ?? 0)}`}</strong>
        <span className="money-kept__what">{what}</span>
        {error && <span>{error}</span>}
      </span>
      {phase !== 'undone' && payment && (
        <button ref={undoButton} type="button" className="money-kept__action" aria-label={`復原收款：${what}`} disabled={phase === 'undoing'} onClick={() => void undo(payment.id)}>
          復原
        </button>
      )}
      {phase !== 'undone' && (
        <Link className="money-kept__action" aria-label={`傳收據：${what}`} to={installmentPath(receivable.caseId, receivable.milestoneId)}>
          傳收據
        </Link>
      )}
      <button type="button" className="money-kept__close" aria-label="關閉剛記的收款" onClick={onClose}>
        ✕
      </button>
    </aside>
  )
}

export default RecordedNotice
