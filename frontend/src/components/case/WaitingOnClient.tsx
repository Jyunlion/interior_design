import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, CaseClientTodo, ClientTodoKind } from '../../api/types.ts'
import { upcomingAppointments } from '../../lib/appointments.ts'
import { expiryLabel, sentTodos, waitingClientAnchor } from '../../lib/attention.ts'
import { remindedOnText } from '../../lib/clientReminders.ts'
import { clientTodoAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { listPath } from '../../lib/clientList.ts'
import { clientItemsAnchor } from '../../lib/clientItems.ts'
import { itemSizesPath } from '../../lib/itemSizes.ts'
import { handoverAnchor } from '../../lib/handover.ts'
import { awaitsReply, inClientOrder, isExpired } from '../../lib/clientTodoList.ts'
import { canExtendTodo, canRemindTodo, extendTodo, recordTodoReminder, todoExpiresIn, todoReminderMessage } from '../../lib/clientTodoReminders.ts'
import { clientTodoActions, clientTodoDetail, waitingText } from '../../lib/clientTodoText.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { formatValidUntil } from '../../lib/quoteValidity.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { formatDay } from '../../lib/schedule.ts'
import { needsPath } from '../../lib/needs.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { datedDecisions, decisionLine, dueDecisions, undatedDecisionsText } from '../../lib/selectionDecisions.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { lineShareUrl } from '../../lib/share.ts'
import { bringIntoView, scrollBehavior } from '../../lib/reveal.ts'
import { waitingHeadingNote } from '../../lib/unsentShares.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'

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
    case 'needs':
      return needsPath(caseId)
    case 'outlets':
    case 'cabinets':
      return listPath(todo.kind, caseId)
    case 'design_agreement':
      return `/design-agreements/${todo.targetId}`
    case 'construction_contract':
      return `/construction-contracts/${todo.targetId}`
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
    case 'item_sizes':
      return itemSizesPath(caseId)
    case 'task':
      return null
  }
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

function isBlockedQuote({ summary }: Case, todo: CaseClientTodo): boolean {
  return todo.kind === 'quote' && Boolean(summary?.outdatedCreditQuotes?.includes(todo.targetId))
}

const shownTodos = 3

function waitingOrder(todos: CaseClientTodo[], today: string): CaseClientTodo[] {
  const longestFirst = [...todos].sort((a, b) => b.waitingDays - a.waitingDays)
  return inClientOrder(longestFirst, today).sort((a, b) => Number(isExpired(b)) - Number(isExpired(a)))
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

type Props = { caseData: Case; open?: boolean; onAlerts?: ReportCaseAlerts }

function WaitingOnClient({ caseData, open = true, onAlerts }: Props) {
  const [todos, setTodos] = useState<CaseClientTodo[]>([])
  const [visits, setVisits] = useState(0)
  const [error, setError] = useState('')
  const [extending, setExtending] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const [unfolded, setUnfolded] = useState(false)
  const [extendedKeys, setExtendedKeys] = useState<string[]>([])
  const today = todayInTaipei()
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${waitingClientAnchor}`
  const hasTodos = todos.length > 0
  const cannotSign = (todo: CaseClientTodo) => isBlockedQuote(caseData, todo)

  const { changed } = useFreshLoad(
    caseData,
    () => api.clientTodos(caseData.id),
    (loaded) => {
      setTodos(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  async function extend(todo: CaseClientTodo) {
    setExtending(todo.targetId)
    try {
      const extended = await extendTodo(todo, today)
      setTodos((current) =>
        current.map((t) => (t.kind === todo.kind && t.targetId === todo.targetId ? { ...t, dueOn: extended.validUntil, overdue: extended.expired } : t)),
      )
      changed()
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
      changed()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  useEffect(() => {
    if (!open || !hasTodos) {
      return
    }
    api
      .listCaseAppointments(caseData.id)
      .then(({ appointments }) => setVisits(upcomingAppointments(appointments ?? [], todayInTaipei()).filter(awaitsReply).length))
      .catch(() => setVisits(0))
  }, [caseData, open, hasTodos])

  useEffect(() => {
    if (targeted && hasTodos && section.current) {
      bringIntoView(section.current, 'start', scrollBehavior())
    }
  }, [targeted, hasTodos])

  useEffect(() => onAlerts?.(waitingClientAnchor, clientTodoAlerts(todos.filter((todo) => !isBlockedQuote(caseData, todo)))), [caseData, todos, onAlerts])

  if (error && (todos.length === 0 || !open)) {
    return <ErrorText message={error} />
  }
  if (todos.length === 0 || !open) {
    return null
  }
  const waiting = sentTodos(todos).filter((todo) => !cannotSign(todo)).length
  const headingNote = waitingHeadingNote(todos)
  const sorted = waitingOrder(todos, today)
  const { first, hidden } = foldRows(sorted, shownTodos)
  return (
    <section ref={section} id={waitingClientAnchor} className="client-todos waiting-client" aria-labelledby="waiting-client-title">
      <h2 id="waiting-client-title" className="section-title">
        等業主處理 {waiting > 0 && <span className="badge badge--attention">{waiting}</span>}{' '}
        {headingNote && <span className="muted">{headingNote}</span>}
      </h2>
      <ul className="group">
        {(unfolded ? sorted : first).map((todo) => (
          <li key={todoKey(todo)} className={todo.overdue ? 'waiting-client__item--overdue' : undefined}>
            <TodoRow path={clientTodoPath(caseData.id, todo)}>
              <span className="group__main">
                <span className="group__title">{clientTodoActions[todo.kind]}</span>
                <span>{clientTodoDetail(todo)}</span>
                {datedDecisions(todo.decisions).map((decision) => (
                  <span key={`${decision.location}-${decision.item}`} className={dueDecisions([decision], today).length > 0 ? 'text-warning' : 'muted'}>
                    {decisionLine(decision, today)}
                  </span>
                ))}
                {undatedDecisionsText(todo.decisions) && <span className="muted">{undatedDecisionsText(todo.decisions)}</span>}
                {todo.dueOn && (
                  <span className={todo.overdue ? 'text-danger' : todoExpiresIn(todo, today) !== null ? 'text-warning' : 'muted'}>{dueText(todo, today)}</span>
                )}
                {cannotSign(todo) && <span className="text-warning">設計費折抵變了，要先更新報價，業主才能簽</span>}
                {todo.transferReported && <span className="text-warning">業主已回報匯款，請確認收款</span>}
                <span className={todo.openedAt || todo.kind === 'task' || todo.kind === 'client_item' || (todo.kind === 'item_sizes' && !todo.unsent) ? 'muted' : 'text-warning'}>{waitingText(todo)}</span>
                {canRemindTodo(todo, today) && todo.lastRemindedAt && <span className="muted">{remindedOnText(todo.lastRemindedAt, todo.remindCount)}</span>}
              </span>
              <span className="group__aside">
                {todo.amount ? <Money amount={todo.amount} /> : null}
                {todo.kind !== 'task' && <span className="chevron" aria-hidden="true">›</span>}
              </span>
            </TodoRow>
            {!cannotSign(todo) && (canRemindTodo(todo, today) || extendedKeys.includes(todoKey(todo))) && (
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
        <MoreRows hidden={hidden} open={unfolded} onToggle={() => setUnfolded(!unfolded)} />
      </ul>
      {visits > 0 && (
        <p className="hint">
          另外有 <Link to={`/cases/${caseData.id}?tab=schedule`}>{visits} 個到場時間</Link>等業主回覆，業主的連結會一起算進要處理的件數。
        </p>
      )}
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
