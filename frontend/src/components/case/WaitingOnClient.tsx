import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, CaseClientTodo, ClientTodoKind } from '../../api/types.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { formatDay } from '../../lib/schedule.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'

const actions: Record<ClientTodoKind, string> = {
  quote: '確認報價',
  change_order: '簽變更單',
  payment: '付工程款',
  design_fee: '付設計費',
  advance: '付代墊款',
  selections: '確認選材',
  meeting: '確認會議紀錄',
  acceptance: '完工驗收簽名',
  settlement: '確認結算單',
}

function clientTodoPath(caseId: number, todo: CaseClientTodo): string {
  switch (todo.kind) {
    case 'quote':
      return quotePath(todo.targetId, caseId)
    case 'change_order':
      return `/change-orders/${todo.targetId}`
    case 'payment':
    case 'design_fee':
    case 'advance':
      return `/cases/${caseId}?tab=payments`
    case 'selections':
      return `/cases/${caseId}?tab=selections`
    case 'meeting':
      return `/cases/${caseId}?tab=meetings`
    case 'acceptance':
      return `/cases/${caseId}?tab=punch`
    case 'settlement':
      return `/cases/${caseId}/settlement`
  }
}

function detail(todo: CaseClientTodo): string {
  if (todo.kind === 'selections') {
    return `${todo.count ?? 0} 項待選`
  }
  if (todo.kind === 'acceptance') {
    return '缺失都已改善'
  }
  return todo.title
}

function dueText(todo: CaseClientTodo): string {
  if (!todo.dueOn) {
    return ''
  }
  if (todo.kind === 'quote') {
    return `報價有效至 ${formatDay(todo.dueOn)}${todo.overdue ? '・已過期，業主不能簽' : ''}`
  }
  const label = todo.kind === 'change_order' ? '回覆期限' : '付款期限'
  return `${label} ${formatDay(todo.dueOn)}${todo.overdue ? '・已逾期' : ''}`
}

function waitingText(todo: CaseClientTodo): string {
  const parts: string[] = []
  if (todo.since) {
    parts.push(todo.waitingDays > 0 ? `已等 ${todo.waitingDays} 天` : '今天送出')
  }
  parts.push(todo.openedAt ? `業主 ${formatShortDateTime(todo.openedAt)} 看過` : '業主還沒開連結')
  return parts.join('・')
}

function WaitingOnClient({ caseData }: { caseData: Case }) {
  const [todos, setTodos] = useState<CaseClientTodo[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .clientTodos(caseData.id)
      .then((loaded) => {
        setTodos(loaded)
        setError('')
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData])

  if (error) {
    return <ErrorText message={error} />
  }
  if (todos.length === 0) {
    return null
  }
  const sorted = [...todos].sort((a, b) => Number(b.overdue) - Number(a.overdue))
  return (
    <section className="client-todos waiting-client" aria-labelledby="waiting-client-title">
      <h2 id="waiting-client-title" className="section-title">
        等業主處理 <span className="badge badge--attention">{todos.length}</span>
      </h2>
      <ul className="group">
        {sorted.map((todo) => (
          <li key={`${todo.kind}-${todo.targetId}`} className={todo.overdue ? 'waiting-client__item--overdue' : undefined}>
            <Link className="group__link" to={clientTodoPath(caseData.id, todo)}>
              <span className="group__main">
                <span className="group__title">{actions[todo.kind]}</span>
                <span>{detail(todo)}</span>
                {todo.dueOn && <span className={todo.overdue ? 'text-danger' : 'muted'}>{dueText(todo)}</span>}
                {todo.transferReported && <span className="text-warning">業主已回報匯款，請確認收款</span>}
                <span className={todo.openedAt ? 'muted' : 'text-warning'}>{waitingText(todo)}</span>
              </span>
              <span className="group__aside">
                {todo.amount ? <Money amount={todo.amount} /> : null}
                <span className="chevron" aria-hidden="true">›</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default WaitingOnClient
