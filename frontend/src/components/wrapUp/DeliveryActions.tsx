import { Suspense, useRef, useState } from 'react'
import { expensesApi } from '../../api/expenses.ts'
import type { WrapUpDelivery } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import type { RowTools } from './WrapUpRow.tsx'

const MaterialOrderExpenseForm = lazyPage(() => import('../MaterialOrderExpense.tsx').then(({ MaterialOrderExpenseForm: Form }) => ({ default: Form })))

function DeliveryActions({ delivery, tools: { settle } }: { delivery: WrapUpDelivery; tools: RowTools }) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const close = useGuardedClose(area, () => setOpen(false))

  if (!open) {
    return (
      <div className="wrap-row__actions">
        <button type="button" className="button button--secondary" aria-label={`記支出：${delivery.item}`} onClick={() => setOpen(true)}>
          記支出
        </button>
      </div>
    )
  }
  return (
    <div ref={area}>
      <Suspense fallback={<p className="muted">載入中…</p>}>
        <MaterialOrderExpenseForm
          order={delivery}
          onCancel={close}
          onRecorded={({ expenseId, expenseAmount }) => settle({ text: `${delivery.item}記了 ${formatMoney(expenseAmount)}`, ...(expenseId !== null && { undo: () => expensesApi.deleteExpense(expenseId) }) })}
        />
      </Suspense>
    </div>
  )
}

export default DeliveryActions
