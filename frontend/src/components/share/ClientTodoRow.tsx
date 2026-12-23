import type { ClientTodo, ClientTodoKind } from '../../api/types.ts'
import { clientTodoActions } from '../../lib/clientTodoActions.ts'
import { clientTodoDeadline, clientTodoSubject, stillDue } from '../../lib/clientTodoList.ts'
import { type ListKind, listNames } from '../../lib/clientList.ts'
import { clientItemsAnchor } from '../../lib/clientItems.ts'
import { itemSizesAnchor } from '../../lib/itemSizes.ts'
import { clientFeedbackAnchor } from '../../lib/clientFeedback.ts'
import { changeAmountText } from '../../lib/clientMessages.ts'
import { wholeAmounts } from '../../lib/format.ts'
import { dismissedReportBrief, transferPendingText } from '../../lib/payments.ts'
import Money from '../Money.tsx'
import { OpenDecisions } from './DecideBy.tsx'
import DocumentLink from './DocumentLink.tsx'
import FoldLink from './FoldLink.tsx'

const anchors: Partial<Record<ClientTodoKind, string>> = { client_item: clientItemsAnchor, item_sizes: itemSizesAnchor, feedback: clientFeedbackAnchor }

function TodoAmount({ kind, amount }: { kind: ClientTodoKind; amount: number }) {
  return kind === 'change_order' ? <span className="money">{changeAmountText(amount)}</span> : <Money amount={amount} />
}

function TodoBody({ todo }: { todo: ClientTodo }) {
  const due = clientTodoDeadline(todo)
  const amount = todo.transferReported ? stillDue(todo) || todo.amount : todo.amount
  return (
    <>
      <span className="group__main">
        <span className="group__title">{todo.asked ? `已請設計師修改${listNames[todo.kind as ListKind]}` : clientTodoActions[todo.kind]}</span>
        <span>{todo.asked ? '改好會再請您確認' : clientTodoSubject(todo)}</span>
        {todo.decisions && todo.decisions.length > 0 && <OpenDecisions decisions={todo.decisions} />}
        {todo.transferReported && <span className="muted">{wholeAmounts(transferPendingText(todo.reportedAmount))}</span>}
        {todo.dismissedReport && <span className="text-warning">{wholeAmounts(dismissedReportBrief(todo.dismissedReport))}{todo.token && '，可打開重新回報'}</span>}
        {due && (
          <span className={todo.overdue ? 'client-todos__passed' : 'muted'}>{due}</span>
        )}
        {!todo.token && !anchors[todo.kind] && <span className="muted">請向設計師索取連結</span>}
      </span>
      <span className="group__aside">
        {amount ? <TodoAmount kind={todo.kind} amount={amount} /> : null}
        {(todo.token || anchors[todo.kind]) && <span className="chevron" aria-hidden="true">›</span>}
      </span>
    </>
  )
}

function ClientTodoRow({ todo }: { todo: ClientTodo }) {
  const anchor = anchors[todo.kind]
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
