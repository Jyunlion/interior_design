import type { ClientTodo, ClientTodoKind } from '../../api/types.ts'
import { askedText, clientTodoDeadline, clientTodoSubject, clientTodoTitle, stillDue, stopsWorkText, todoPlaces } from '../../lib/clientTodoList.ts'
import { wholeAmounts, changeAmountText } from '../../lib/format.ts'
import Money from '../Money.tsx'
import { NextDecision } from './DecideBy.tsx'
import DocumentLink from './DocumentLink.tsx'
import FoldLink from './FoldLink.tsx'
import { dismissedReportBrief, transferPendingText } from '../../lib/paymentText.ts'

function TodoAmount({ kind, amount }: { kind: ClientTodoKind; amount: number }) {
  return kind === 'change_order' ? <span className="money">{changeAmountText(amount)}</span> : <Money amount={amount} />
}

function TodoBody({ todo }: { todo: ClientTodo }) {
  const due = clientTodoDeadline(todo)
  const decision = todo.decisions?.find(({ by }) => by)
  const amount = todo.transferReported ? stillDue(todo) || todo.amount : todo.amount
  return (
    <>
      <span className="group__main">
        <span className="group__title">{clientTodoTitle(todo)}</span>
        {decision && !todo.asked ? <NextDecision decision={decision} count={todo.count ?? 1} /> : <span>{todo.asked ? askedText(todo.kind) : clientTodoSubject(todo)}</span>}
        {todo.stopsWork && <strong className="text-warning">{stopsWorkText}</strong>}
        {todo.transferReported && <span className="muted">{wholeAmounts(transferPendingText(todo.reportedAmount))}</span>}
        {todo.dismissedReport && <span className="text-warning">{wholeAmounts(dismissedReportBrief(todo.dismissedReport))}{todo.token && '，可打開重新回報'}</span>}
        {due && (
          <span className={todo.overdue ? 'client-todos__passed' : 'muted'}>{due}</span>
        )}
        {!todo.token && !todoPlaces[todo.kind] && !todo.revising && <span className="muted">請向設計師索取連結</span>}
      </span>
      <span className="group__aside">
        {amount ? <TodoAmount kind={todo.kind} amount={amount} /> : null}
        {(todo.token || todoPlaces[todo.kind]) && <span className="chevron" aria-hidden="true">›</span>}
      </span>
    </>
  )
}

function ClientTodoRow({ todo }: { todo: ClientTodo }) {
  const anchor = todoPlaces[todo.kind]
  if (anchor) {
    return (
      <FoldLink className="group__link" to={anchor}>
        <TodoBody todo={todo} />
      </FoldLink>
    )
  }
  if (todo.token) {
    return (
      <DocumentLink className="group__link" token={todo.token} from="todo">
        <TodoBody todo={todo} />
      </DocumentLink>
    )
  }
  return (
    <div className="group__link">
      <TodoBody todo={todo} />
    </div>
  )
}

export default ClientTodoRow
