import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ClientDoneTask, ClientTodo, ClientTodoKind } from '../../api/types.ts'
import { clientItemsAnchor, quantityText } from '../../lib/clientItems.ts'
import { clientFeedbackAnchor } from '../../lib/clientFeedback.ts'
import { changeAmountText } from '../../lib/clientMessages.ts'
import { formatMoney } from '../../lib/format.ts'
import { monthDay } from '../../lib/moneyLineState.ts'
import { dismissedReportBrief, remainingAfterReports, transferPendingText } from '../../lib/payments.ts'
import { formatDay } from '../../lib/schedule.ts'
import Money from '../Money.tsx'
import ClientTaskItem from './ClientTaskItem.tsx'
import type { UpdateProps } from './updateProps.ts'

const actions: Record<ClientTodoKind, string> = {
  quote: '確認報價',
  change_order: '簽核變更單',
  payment: '工程款請款',
  design_fee: '設計費請款',
  advance: '代墊款請款',
  selections: '確認選材',
  meeting: '確認會議紀錄',
  acceptance: '完工驗收簽名',
  settlement: '確認結算單',
  drawing: '簽名確認圖面',
  task: '設計師請您',
  client_item: '自備品送到工地',
  feedback: '留下完工回饋',
  handover: '交屋點交簽收',
  proposal: '看設計提案、選方案',
  design_agreement: '簽設計委託單',
}

const anchors: Partial<Record<ClientTodoKind, string>> = { client_item: clientItemsAnchor, feedback: clientFeedbackAnchor }

function dueText(todo: ClientTodo): string {
  if (!todo.dueOn) {
    return ''
  }
  if (todo.kind === 'quote') {
    return `報價有效至 ${formatDay(todo.dueOn)}`
  }
  if (todo.kind === 'design_agreement') {
    return `委託單有效至 ${formatDay(todo.dueOn)}`
  }
  if (todo.kind === 'client_item') {
    return `請於 ${formatDay(todo.dueOn)}前送到工地`
  }
  const label = todo.kind === 'change_order' ? '回覆期限' : '付款期限'
  return `${label} ${formatDay(todo.dueOn)}${todo.dueChangedFrom ? `，原訂 ${formatDay(todo.dueChangedFrom)}` : ''}`
}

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
  return todo.title
}

function stillDue(todo: ClientTodo): number {
  return remainingAfterReports(todo.amount ?? 0, todo.reportedAmount, todo.transferReported)
}

function deadline(todo: ClientTodo): string {
  if (!todo.transferReported) {
    return dueText(todo)
  }
  const remaining = stillDue(todo)
  if (remaining <= 0) {
    return ''
  }
  const due = dueText(todo)
  return due ? `尚差 ${formatMoney(remaining)}・${due}` : `尚差 ${formatMoney(remaining)}`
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
        <span className="group__title">{actions[todo.kind]}</span>
        <span>{detail(todo)}</span>
        {todo.transferReported && <span className="muted">{transferPendingText(todo.reportedAmount)}</span>}
        {todo.dismissedReport && <span className="text-warning">{dismissedReportBrief(todo.dismissedReport)}{todo.token && '，可打開重新回報'}</span>}
        {due && (
          <span className={todo.overdue ? 'text-danger' : 'muted'}>
            {due}
            {todo.overdue && '・已逾期'}
          </span>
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

function DoneTaskItem({ token, task }: { token: string; task: ClientDoneTask }) {
  return (
    <div className="group__item client-task stack">
      <span className="group__main">
        <span className="group__title">{task.title}</span>
        <span className="client-task__done">已完成 {monthDay(task.doneOn)}</span>
      </span>
      {task.acked && <p className="client-task__ack">{task.ackNote ? `設計師已收到：${task.ackNote}` : '設計師已收到'}</p>}
      {task.photoIds.length > 0 && (
        <div className="photo-grid todo__photos">
          {task.photoIds.map((id, index) => (
            <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${task.title} 的照片 ${index + 1}`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

function ClientTodos({ token, todos, doneTasks = [], onUpdated }: UpdateProps & { todos: ClientTodo[]; doneTasks?: ClientDoneTask[] }) {
  if (todos.length === 0 && doneTasks.length === 0) {
    return null
  }
  return (
    <section className="client-todos" aria-labelledby="client-todos-title">
      <h2 id="client-todos-title">
        待您處理 {todos.length > 0 && <span className="badge badge--attention">{todos.length}</span>}
      </h2>
      <ul className="group">
        {todos.map((todo, index) => (
          <li key={`${todo.kind}-${todo.token ?? todo.id ?? index}`}>
            {todo.kind === 'task' ? (
              <ClientTaskItem token={token} todo={todo} onUpdated={onUpdated} />
            ) : anchors[todo.kind] ? (
              <a className="group__link" href={`#${anchors[todo.kind]}`}>
                <TodoBody todo={todo} />
              </a>
            ) : todo.token ? (
              <a className="group__link" href={`/s/${todo.token}`}>
                <TodoBody todo={todo} />
              </a>
            ) : (
              <div className="group__link">
                <TodoBody todo={todo} />
              </div>
            )}
          </li>
        ))}
        {doneTasks.map((task) => (
          <li key={`done-${task.id}`}>
            <DoneTaskItem token={token} task={task} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export default ClientTodos
