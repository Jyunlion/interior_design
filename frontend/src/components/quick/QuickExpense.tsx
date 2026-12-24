import { api } from '../../api/client.ts'
import type { ExpenseInput } from '../../api/types.ts'
import { payeeOptions, payeeTrade } from '../../lib/crews.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { crewsOnDay } from '../../lib/schedule.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { ExpenseForm, type ExpenseDraft } from '../case/ExpensesTab.tsx'

type Props = {
  target: { id: number; name: string }
  day: string
  kept: KeptForm<ExpenseDraft>
  onSubmit: (input: ExpenseInput) => Promise<boolean>
}

const suggestionsShown = 5

function QuickExpense({ target, day, kept, onSubmit }: Props) {
  const contactsInfo = useLoaded('crew-contacts', api.listCrewContacts)
  const expenses = useLoaded(`expenses:${target.id}`, () => api.listExpenses(target.id))
  const schedule = useLoaded(`schedule:${target.id}`, () => api.listCaseSchedule(target.id))
  const contacts = contactsInfo.value ?? []
  const past = (expenses.value ?? []).map((expense) => expense.payee)
  const onSite = crewsOnDay(schedule.value ?? [], day).map((crew) => crew.crewName)
  const suggested = [...new Set([...onSite, ...past].filter(Boolean))].slice(0, suggestionsShown)

  return (
    <ExpenseForm
      caseId={target.id}
      kept={kept}
      submitLabel={`存到 ${target.name}`}
      onSubmit={onSubmit}
      payees={{
        options: payeeOptions(contacts, [...new Set(past)]),
        tradeOf: (payee, trade) => payeeTrade(contacts, payee, trade),
        needs: [contactsInfo],
        contacts,
        onAliasAdded: (updated) => contactsInfo.set(contacts.map((contact) => (contact.id === updated.id ? updated : contact))),
        suggested,
      }}
    />
  )
}

export default QuickExpense
