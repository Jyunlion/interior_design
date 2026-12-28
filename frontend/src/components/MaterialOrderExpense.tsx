import { Suspense } from 'react'
import type { MaterialOrder } from '../api/types.ts'
import { formatMoney } from '../lib/format.ts'
import { lazyPage } from '../lib/lazyPage.ts'
import type { MaterialOrderExpenseFormProps } from './MaterialOrderExpenseForm.tsx'

const LazyForm = lazyPage<MaterialOrderExpenseFormProps>(() => import('./MaterialOrderExpenseForm.tsx'))

export function MaterialOrderExpenseBadge({ order }: { order: Pick<MaterialOrder, 'expenseId' | 'expenseAmount'> }) {
  if (order.expenseId === null) {
    return null
  }
  return <span className="badge material-order__expense">已記支出 {formatMoney(order.expenseAmount)}</span>
}

export function MaterialOrderExpenseForm(props: MaterialOrderExpenseFormProps) {
  return (
    <Suspense fallback={<p className="muted">載入中…</p>}>
      <LazyForm {...props} />
    </Suspense>
  )
}
