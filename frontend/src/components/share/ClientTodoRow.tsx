import type { ClientTodo, ClientTodoKind } from '../../api/types.ts'
import { clientTodoActions } from '../../lib/clientTodoActions.ts'
import { clientTodoDueText } from '../../lib/clientTodoList.ts'
import { clientItemsAnchor, quantityText } from '../../lib/clientItems.ts'
import { clientFeedbackAnchor } from '../../lib/clientFeedback.ts'
import { changeAmountText } from '../../lib/clientMessages.ts'
import { unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { dismissedReportBrief, remainingAfterReports, transferPendingText } from '../../lib/payments.ts'
import Money from '../Money.tsx'
import { OpenDecisions } from './DecideBy.tsx'
import FoldLink from './FoldLink.tsx'

const anchors: Partial<Record<ClientTodoKind, string>> = { client_item: clientItemsAnchor, feedback: clientFeedbackAnchor }

function detail(todo: ClientTodo): string {
  if (todo.kind === 'selections') {
    return `${todo.count ?? 0} 項待選`
  }
  if (todo.kind === 'acceptance') {
    return '缺失都已改善，請確認後簽名'
  }
  if (todo.kind === 'client_item') {
    return `${todo.title}${quantityText(todo.count ?? 1)}`
  }
  if (todo.kind === 'feedback') {
    return '有空時給我們評分與幾句話'
  }
  if (todo.kind === 'handover') {
    return todo.count ? `還有 ${todo.count} 項等您確認收到` : '都確認收到了，請簽名'
  }
  return todo.label ?? todo.title
}

function stillDue(todo: ClientTodo): number {
  return remainingAfterReports(todo.amount ?? 0, todo.reportedAmount, todo.transferReported)
}

function deadline(todo: ClientTodo): string {
  if (!todo.transferReported) {
    return clientTodoDueText(todo)
  }
  const remaining = stillDue(todo)
  if (remaining <= 0) {
    return ''
  }
  const due = clientTodoDueText(todo)
  return due ? `尚差 ${unbrokenMoney(remaining)}・${due}` : `尚差 ${unbrokenMoney(remaining)}`
}

function TodoAmount({ kind, amount }: { kind: ClientTodoKind; amount: number }) {
  return kind === 'change_order' ? <span className="money">{changeAmountText(amount)}</span> : <Money amount={amount} />
}

function TodoBody({ todo }: { todo: ClientTodo }) {
  const due = deadline(todo)
  const amount = todo.transferReported ? stillDue(todo) || todo.amount : todo.amount
  return (
    <>
      <span className="group__main">
        <span className="group__title">{clientTodoActions[todo.kind]}</span>
        <span>{detail(todo)}</span>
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
      <a className="group__link" href={`/s/${todo.token}`}>
        <TodoBody todo={todo} />
      </a>
    )
  }
  return (
    <div className="group__link">
      <TodoBody todo={todo} />
    </div>
  )
}

export default ClientTodoRow
