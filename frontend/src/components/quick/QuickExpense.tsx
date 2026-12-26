import { quickApi } from '../../api/quick.ts'
import { payeeOptions, payeeTrade } from '../../lib/crews.ts'
import type { ExpenseDraft } from '../../lib/expenseDraft.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { quickPayees } from '../../lib/quickPayees.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { ExpenseForm } from '../case/ExpensesTab.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { crewsOnDay } from '../../lib/crewsOnDay.ts'

type Props = {
  target: { id: number; name: string }
  day: string
  kept: KeptForm<ExpenseDraft>
  submitLabel: string
  onSubmit: () => Promise<boolean>
}

function QuickExpense({ target, day, kept, submitLabel, onSubmit }: Props) {
  const contactsInfo = useLoaded('crew-contacts', casePageApi.listCrewContacts)
  const usualInfo = useLoaded('expense-payees', quickApi.listPayees)
  const expenses = useLoaded(`expenses:${target.id}`, () => casePageApi.listExpenses(target.id))
  const schedule = useLoaded(`schedule:${target.id}`, () => casePageApi.listCaseSchedule(target.id))
  const contacts = contactsInfo.value ?? []
  const usual = usualInfo.value ?? []
  const inCase = (expenses.value ?? []).map((expense) => expense.payee)
  const onSite = crewsOnDay(schedule.value ?? [], day).map((crew) => crew.crewName)
  const settled = [contactsInfo, usualInfo, expenses, schedule].every(({ phase }) => phase !== 'loading')

  return (
    <ExpenseForm
      caseId={target.id}
      kept={kept}
      submitLabel={submitLabel}
      onSubmit={onSubmit}
      payees={{
        options: payeeOptions(contacts, [...new Set([...inCase, ...usual.map(({ payee }) => payee)])]),
        tradeOf: (payee, trade) => payeeTrade(contacts, payee, trade),
        contacts,
        onAliasAdded: (updated) => contactsInfo.set(contacts.map((contact) => (contact.id === updated.id ? updated : contact))),
        suggested: settled ? quickPayees({ onSite, inCase, usual, contacts }) : [],
      }}
    />
  )
}

export default QuickExpense
