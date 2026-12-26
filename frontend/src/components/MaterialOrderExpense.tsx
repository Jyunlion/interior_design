import { useState } from 'react'
import type { MaterialOrder } from '../api/types.ts'
import { formatMoney } from '../lib/format.ts'
import { materialOrderExpenseDraft } from '../lib/materialOrders.ts'
import { ExpenseForm, type PayeeChoices } from './case/ExpensesTab.tsx'
import ErrorText from './ErrorText.tsx'
import { selectionsApi } from '../api/selections.ts'
import { errorMessage } from '../api/request.ts'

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
      <ExpenseForm
        caseId={order.caseId}
        initial={materialOrderExpenseDraft(order)}
        payees={vendorPayeeChoices}
        submitLabel="記成支出"
        onCancel={onCancel}
        onSubmit={async (input) => {
          try {
            onRecorded(await selectionsApi.createMaterialOrderExpense(order.id, input))
            return true
          } catch (failure) {
            setError(errorMessage(failure))
            return false
          }
        }}
      />
      <ErrorText message={error} />
    </div>
  )
}
