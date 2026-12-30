import { useState } from 'react'
import type { MaterialOrder } from '../api/types.ts'
import { materialOrderExpenseDraft } from '../lib/materialOrders.ts'
import ExpenseForm from './case/ExpenseForm.tsx'
import type { PayeeChoices } from '../lib/useUsualPayees.ts'
import ErrorText from './ErrorText.tsx'
import { selectionsApi } from '../api/selections.ts'
import { errorMessage } from '../api/request.ts'

const vendorPayeeChoices: PayeeChoices = { options: [], tradeOf: () => undefined, contacts: [], onAliasAdded: () => {} }

export type MaterialOrderExpenseFormProps = { order: MaterialOrder; onRecorded: (order: MaterialOrder) => void; onCancel: () => void }

function MaterialOrderExpenseForm({ order, onRecorded, onCancel }: MaterialOrderExpenseFormProps) {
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

export default MaterialOrderExpenseForm
