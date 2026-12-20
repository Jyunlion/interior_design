import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { MaterialOrder } from '../api/types.ts'
import { formatMoney } from '../lib/format.ts'
import { materialOrderExpenseDraft } from '../lib/materialOrders.ts'
import { ExpenseForm, type PayeeChoices } from './case/ExpensesTab.tsx'
import ErrorText from './ErrorText.tsx'

const vendorPayeeChoices: PayeeChoices = { options: [], tradeOf: () => undefined, contacts: [], onAliasAdded: () => {} }

export function MaterialOrderExpenseBadge({ order }: { order: Pick<MaterialOrder, 'expenseId' | 'expenseAmount'> }) {
  if (order.expenseId === null) {
    return null
  }
  return <span className="badge material-order__expense">已記支出 {formatMoney(order.expenseAmount)}</span>
}

type FormProps = { order: MaterialOrder; onRecorded: (order: MaterialOrder) => void; onCancel: () => void }

export function MaterialOrderExpenseForm({ order, onRecorded, onCancel }: FormProps) {
  const [error, setError] = useState('')
  return (
    <div className="stack" role="group" aria-label={`記成支出：${order.item}`}>
      <p className="hint">進貨款記成這案的支出，會算進成本與毛利。填金額後再存。</p>
      <ExpenseForm
        caseId={order.caseId}
        initial={materialOrderExpenseDraft(order)}
        payees={vendorPayeeChoices}
        submitLabel="記成支出"
        onCancel={onCancel}
        onSubmit={async (input) => {
          try {
            onRecorded(await api.createMaterialOrderExpense(order.id, input))
          } catch (failure) {
            setError(errorMessage(failure))
          }
        }}
      />
      <ErrorText message={error} />
    </div>
  )
}
