import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, CaseClientTodo, ClientTodoKind } from '../../api/types.ts'
import { expiryLabel, waitingClientAnchor } from '../../lib/attention.ts'
import { remindedOnText } from '../../lib/clientReminders.ts'
import { clientItemsAnchor, quantityText } from '../../lib/clientItems.ts'
import { handoverAnchor } from '../../lib/handover.ts'
import { canExtendTodo, canRemindTodo, extendTodo, recordTodoReminder, todoExpiresIn, todoReminderMessage } from '../../lib/clientTodoReminders.ts'
import { formatShortDateTime, todayInTaipei } from '../../lib/format.ts'
import { formatValidUntil } from '../../lib/quoteValidity.ts'
import { formatDay } from '../../lib/schedule.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { lineShareUrl } from '../../lib/share.ts'
import { scrollBehavior } from '../../lib/reveal.ts'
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
  drawing: '簽名確認圖面',
  task: '設計師交辦',
  client_item: '自備品送到工地',
  feedback: '留下完工回饋',
  handover: '交屋點交簽收',
  proposal: '看設計提案、選方案',
  design_agreement: '簽設計委託單',
}

function clientTodoPath(caseId: number, todo: CaseClientTodo): string | null {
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
    case 'proposal':
      return `/proposals/${todo.targetId}`
    case 'design_agreement':
      return `/design-agreements/${todo.targetId}`
    case 'acceptance':
    case 'feedback':
      return `/cases/${caseId}?tab=punch`
    case 'handover':
      return `/cases/${caseId}?tab=punch#${handoverAnchor}`
    case 'settlement':
      return `/cases/${caseId}/settlement`
    case 'drawing':
      return `/cases/${caseId}?tab=documents`
    case 'client_item':
      return `/cases/${caseId}?tab=selections#${clientItemsAnchor}`
    case 'task':
      return null
  }
}

function detail(todo: CaseClientTodo): string {
  if (todo.kind === 'selections') {
    return `${todo.count ?? 0} 項待選`
  }
  if (todo.kind === 'acceptance') {
    return '缺失都已改善'
  }
  if (todo.kind === 'handover') {
    return todo.count ? `業主還有 ${todo.count} 項沒勾收到` : '業主都勾了，等簽名'
  }
  if (todo.kind === 'client_item') {
    return `${todo.title}${quantityText(todo.count ?? 1)}`
  }
  return todo.title
}

const dueLabels: Partial<Record<ClientTodoKind, string>> = { change_order: '回覆期限', task: '到期', client_item: '送到工地期限' }

const expiringNames: Partial<Record<ClientTodoKind, string>> = { quote: '報價', design_agreement: '委託單' }

function dueText(todo: CaseClientTodo, today: string): string {
  if (!todo.dueOn) {
    return ''
  }
  const document = expiringNames[todo.kind]
  if (document) {
    const soon = todoExpiresIn(todo, today)
    const status = todo.overdue ? '・已過期，業主不能簽' : soon !== null ? `・${expiryLabel(document, soon)}` : ''
    return `${document}有效至 ${formatDay(todo.dueOn)}${status}`
  }
  const label = dueLabels[todo.kind] ?? '付款期限'
  return `${label} ${formatDay(todo.dueOn)}${todo.overdue ? '・已逾期' : ''}`
}

const billedKinds: ClientTodoKind[] = ['payment', 'design_fee', 'advance']

function waitingText(todo: CaseClientTodo): string {
  if (todo.unsent) {
    return '連結還沒傳給業主'
  }
  const parts: string[] = []
  if (todo.since) {
    parts.push(todo.waitingDays > 0 ? `已等 ${todo.waitingDays} 天` : billedKinds.includes(todo.kind) ? '今天請款' : '今天送出')
  }
  if (todo.kind === 'task') {
    parts.push('業主在進度連結按「我完成了」後會通知您')
  } else if (todo.kind === 'client_item') {
    parts.push('業主可在進度連結回報已買或已送到')
  } else {
    parts.push(todo.openedAt ? `業主 ${formatShortDateTime(todo.openedAt)} 看過` : '業主還沒開連結')
  }
  return parts.join('・')
}

function todoKey(todo: CaseClientTodo): string {
  return `${todo.kind}-${todo.targetId}`
}

function TodoRow({ path, children }: { path: string | null; children: ReactNode }) {
  return path ? (
    <Link className="group__link" to={path}>
      {children}
    </Link>
  ) : (
    <div className="group__link">{children}</div>
  )
}

type TodoActionsProps = { todo: CaseClientTodo; extendable: boolean; extending: boolean; reminderHref: string; onExtend: () => void; onRemind: () => void }

function TodoActions({ todo, extendable, extending, reminderHref, onExtend, onRemind }: TodoActionsProps) {
  const extendFirst = extendable && todo.overdue
  const reminder = (
    <a className={`button button--small ${extendFirst ? 'button--secondary' : 'button--line'}`} href={reminderHref} target="_blank" rel="noreferrer" onClick={onRemind}>
      LINE 提醒業主
    </a>
  )
  return (
    <div className="waiting-client__actions">
      {!extendFirst && reminder}
      {extendable && (
        <button type="button" className={`button button--small ${extendFirst ? 'button--primary' : 'button--secondary'}`} disabled={extending} onClick={onExtend}>
          延長 30 天
        </button>
      )}
      {extendFirst && reminder}
    </div>
  )
}

function WaitingOnClient({ caseData }: { caseData: Case }) {
  const [todos, setTodos] = useState<CaseClientTodo[]>([])
  const [error, setError] = useState('')
  const [extending, setExtending] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const [extendedKeys, setExtendedKeys] = useState<string[]>([])
  const today = todayInTaipei()
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${waitingClientAnchor}`
  const hasTodos = todos.length > 0

  async function extend(todo: CaseClientTodo) {
    setExtending(todo.targetId)
    try {
      const extended = await extendTodo(todo, today)
      setTodos((current) =>
        current.map((t) => (t.kind === todo.kind && t.targetId === todo.targetId ? { ...t, dueOn: extended.validUntil, overdue: extended.expired } : t)),
      )
      setExtendedKeys((keys) => (todo.overdue ? [...keys, todoKey(todo)] : keys))
      setNotice(`${expiringNames[todo.kind]}有效期限已延長到 ${formatValidUntil(extended.validUntil)}${todo.overdue ? '，業主又能簽了，可以傳 LINE 讓業主知道' : ''}`)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setExtending(null)
    }
  }

  async function recordReminder(todo: CaseClientTodo) {
    try {
      const reminded = await recordTodoReminder(caseData.id, todo)
      setTodos((current) =>
        current.map((t) =>
          t.kind === todo.kind && t.targetId === todo.targetId
            ? { ...t, lastRemindedAt: reminded.lastRemindedAt ?? undefined, remindCount: reminded.remindCount }
            : t,
        ),
      )
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  useEffect(() => {
    api
      .clientTodos(caseData.id)
      .then((loaded) => {
        setTodos(loaded)
        setError('')
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData])

  useEffect(() => {
    if (targeted && hasTodos) {
      section.current?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    }
  }, [targeted, hasTodos])

  if (error && todos.length === 0) {
    return <ErrorText message={error} />
  }
  if (todos.length === 0) {
    return null
  }
  const sorted = [...todos].sort((a, b) => Number(b.overdue) - Number(a.overdue))
  return (
    <section ref={section} id={waitingClientAnchor} className="client-todos waiting-client" aria-labelledby="waiting-client-title">
      <h2 id="waiting-client-title" className="section-title">
        等業主處理 <span className="badge badge--attention">{todos.length}</span>
      </h2>
      <ul className="group">
        {sorted.map((todo) => (
          <li key={todoKey(todo)} className={todo.overdue ? 'waiting-client__item--overdue' : undefined}>
            <TodoRow path={clientTodoPath(caseData.id, todo)}>
              <span className="group__main">
                <span className="group__title">{actions[todo.kind]}</span>
                <span>{detail(todo)}</span>
                {todo.dueOn && (
                  <span className={todo.overdue ? 'text-danger' : todoExpiresIn(todo, today) !== null ? 'text-warning' : 'muted'}>{dueText(todo, today)}</span>
                )}
                {todo.transferReported && <span className="text-warning">業主已回報匯款，請確認收款</span>}
                <span className={todo.openedAt || todo.kind === 'task' || todo.kind === 'client_item' ? 'muted' : 'text-warning'}>{waitingText(todo)}</span>
                {canRemindTodo(todo, today) && todo.lastRemindedAt && <span className="muted">{remindedOnText(todo.lastRemindedAt, todo.remindCount)}</span>}
              </span>
              <span className="group__aside">
                {todo.amount ? <Money amount={todo.amount} /> : null}
                {todo.kind !== 'task' && <span className="chevron" aria-hidden="true">›</span>}
              </span>
            </TodoRow>
            {(canRemindTodo(todo, today) || extendedKeys.includes(todoKey(todo))) && (
              <TodoActions
                todo={todo}
                extendable={canExtendTodo(todo, today)}
                extending={extending !== null}
                reminderHref={lineShareUrl(todoReminderMessage(caseData, todo))}
                onExtend={() => void extend(todo)}
                onRemind={() => void recordReminder(todo)}
              />
            )}
          </li>
        ))}
      </ul>
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default WaitingOnClient
