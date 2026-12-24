import { type ReactNode, useState } from 'react'
import type { Expense } from '../../api/types.ts'
import { everyExpense, expenseChoices, type ExpenseChoice, type ExpenseFilter, type ExpenseGroup, expenseGroups, filterExpenses, isFiltered, sumExpenses, tradeOf, unpaidGroupKey } from '../../lib/expenseList.ts'
import { foldRows } from '../../lib/foldRows.ts'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'

const unpaidShown = 3
const enoughToFilter = 6

type Props = { expenses: Expense[]; isSaved: (id: number) => boolean; renderRow: (expense: Expense) => ReactNode }

function ExpenseList({ expenses, isSaved, renderRow }: Props) {
  const [chosen, setChosen] = useState<ExpenseFilter>(everyExpense)
  const matching = filterExpenses(expenses, chosen)
  const filter = matching.length > 0 ? chosen : everyExpense
  const filtered = isFiltered(filter)
  const shown = filtered ? matching : expenses
  const groups = expenseGroups(shown)
  const latestMonth = groups.find(({ key }) => key !== unpaidGroupKey)?.key

  return (
    <section className="expense-list" aria-label="支出明細">
      <h2 className="section-title">
        <span>
          支出明細 <span className="muted">{expenses.length} 筆，只有你看得到</span>
        </span>
      </h2>
      {expenses.length >= enoughToFilter && <Filters expenses={expenses} filter={filter} onFilter={setChosen} />}
      {filtered && (
        <p className="expense-list__result" role="status">
          <span>
            {shown.length} 筆，共 <Money amount={sumExpenses(shown)} />
          </span>
          <button type="button" className="button button--quiet button--small" onClick={() => setChosen(everyExpense)}>
            看全部
          </button>
        </p>
      )}
      {groups.map((group) => (
        <Group key={`${group.key}-${filtered}`} group={group} whole={filtered} startsOpen={filtered || group.key === unpaidGroupKey || group.key === latestMonth} isSaved={isSaved} renderRow={renderRow} />
      ))}
    </section>
  )
}

type FiltersProps = { expenses: Expense[]; filter: ExpenseFilter; onFilter: (filter: ExpenseFilter) => void }

function Filters({ expenses, filter, onFilter }: FiltersProps) {
  const unpaid = expenses.filter(({ paid }) => !paid).length
  return (
    <div className="expense-list__filters" role="group" aria-label="篩選支出">
      {unpaid > 0 && (
        <button type="button" className={`chip-link${filter.unpaid ? ' chip-link--active' : ''}`} aria-pressed={filter.unpaid} onClick={() => onFilter({ ...filter, unpaid: !filter.unpaid })}>
          未付 {unpaid}
        </button>
      )}
      <Choice label="工種" value={filter.trade} choices={expenseChoices(expenses, tradeOf)} onChoose={(trade) => onFilter({ ...filter, trade })} />
      <Choice label="對象" value={filter.payee} choices={expenseChoices(expenses, ({ payee }) => payee)} onChoose={(payee) => onFilter({ ...filter, payee })} />
    </div>
  )
}

function Choice({ label, value, choices, onChoose }: { label: string; value: string; choices: ExpenseChoice[]; onChoose: (value: string) => void }) {
  return (
    <span className={`chip-link expense-choice${value ? ' chip-link--active' : ''}`}>
      <span className="expense-choice__text" aria-hidden="true">
        {value || label}
      </span>
      <span aria-hidden="true"> ▾</span>
      <select aria-label={`依${label}看`} value={value} onChange={(event) => onChoose(event.target.value)}>
        <option value="">全部{label}</option>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    </span>
  )
}

type GroupProps = Pick<Props, 'isSaved' | 'renderRow'> & { group: ExpenseGroup; whole: boolean; startsOpen: boolean }

function Group({ group: { key, title, expenses, total }, whole, startsOpen, isSaved, renderRow }: GroupProps) {
  const [chosen, setChosen] = useState<boolean | null>(null)
  const [everyRow, setEveryRow] = useState(false)
  const open = chosen ?? (startsOpen || expenses.some(({ id }) => isSaved(id)))
  const folded = foldRows(expenses, key === unpaidGroupKey && !whole ? unpaidShown : expenses.length)
  const allRows = everyRow || expenses.slice(folded.first.length).some(({ id }) => isSaved(id))
  return (
    <section className="expense-group" aria-label={title}>
      <h3>
        <button type="button" aria-expanded={open} onClick={() => setChosen(!open)}>
          <span>
            {title} <span className="muted">{expenses.length} 筆</span>
          </span>
          <Money amount={total} />
        </button>
      </h3>
      {open && (
        <ul className="group" aria-label={`支出明細：${title}`}>
          {(allRows ? expenses : folded.first).map(renderRow)}
          <MoreRows hidden={folded.hidden} open={allRows} unit="筆" onToggle={() => setEveryRow(!allRows)} />
        </ul>
      )}
    </section>
  )
}

export default ExpenseList
