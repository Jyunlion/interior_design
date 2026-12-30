import { casePageApi } from '../../api/casePage.ts'
import type { ExpenseDraft } from '../../lib/expenseDraft.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useUsualPayees } from '../../lib/useUsualPayees.ts'
import ExpenseForm from '../case/ExpenseForm.tsx'

type Props = {
  target: { id: number; name: string }
  day: string
  kept: KeptForm<ExpenseDraft>
  submitLabel: string
  onSubmit: () => Promise<boolean>
}

function QuickExpense({ target, day, kept, submitLabel, onSubmit }: Props) {
  const contacts = useLoaded('crew-contacts', casePageApi.listCrewContacts)
  const expenses = useLoaded(`expenses:${target.id}`, () => casePageApi.listExpenses(target.id))
  const inCase = expenses.phase === 'loading' ? null : (expenses.value ?? []).map(({ payee }) => payee)
  const payees = useUsualPayees({ caseId: target.id, day, contacts, inCase })

  return <ExpenseForm caseId={target.id} kept={kept} submitLabel={submitLabel} onSubmit={onSubmit} payees={payees} />
}

export default QuickExpense
