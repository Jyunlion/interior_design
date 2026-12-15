import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, CaseClientTodo, ClientTodoKind } from '../../api/types.ts'
import { quoteExpiryLabel, waitingClientAnchor } from '../../lib/attention.ts'
import {
  acceptanceReminderMessage,
  changeOrderReminderMessage,
  meetingReminderMessage,
  meetingTodoMeeting,
  quoteReminderMessage,
  remindedOnText,
  selectionsReminderMessage,
  settlementReminderMessage,
  waitedTooLong,
} from '../../lib/clientReminders.ts'
import { formatShortDateTime, todayInTaipei } from '../../lib/format.ts'
import { extendedValidUntil, formatValidUntil, quoteExpiresInDays } from '../../lib/quoteValidity.ts'
import { formatDay } from '../../lib/schedule.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { lineShareUrl, shareUrl } from '../../lib/share.ts'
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

function expiresIn(todo: CaseClientTodo, today: string): number | null {
  return todo.kind === 'quote' && todo.dueOn && !todo.overdue ? quoteExpiresInDays(todo.dueOn, today) : null
}

function canExtend(todo: CaseClientTodo, today: string): boolean {
  return todo.kind === 'quote' && Boolean(todo.dueOn) && (todo.overdue || expiresIn(todo, today) !== null)
}

const waitReminderKinds: ClientTodoKind[] = ['meeting', 'selections', 'acceptance', 'settlement']

function canRemind(todo: CaseClientTodo, today: string): boolean {
  if (waitReminderKinds.includes(todo.kind)) {
    return Boolean(todo.since) && waitedTooLong(todo.waitingDays)
  }
  return canExtend(todo, today) || (todo.kind === 'change_order' && todo.overdue)
}

async function recordTodoReminder(caseId: number, todo: CaseClientTodo): Promise<{ lastRemindedAt?: string | null; remindCount?: number }> {
  switch (todo.kind) {
    case 'change_order':
      return api.recordChangeOrderReminder(todo.targetId)
    case 'meeting':
      return api.recordMeetingReminder(todo.targetId)
    case 'selections':
      return api.recordSelectionsReminder(caseId)
    case 'acceptance':
      return api.recordAcceptanceReminder(caseId)
    case 'settlement':
      return api.recordSettlementReminder(todo.targetId)
    default:
      return api.recordQuoteReminder(todo.targetId)
  }
}

function dueText(todo: CaseClientTodo, today: string): string {
  if (!todo.dueOn) {
    return ''
  }
  if (todo.kind === 'quote') {
    const soon = expiresIn(todo, today)
    const status = todo.overdue ? '・已過期，業主不能簽' : soon !== null ? `・${quoteExpiryLabel(soon)}` : ''
    return `報價有效至 ${formatDay(todo.dueOn)}${status}`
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
  const [extending, setExtending] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const today = todayInTaipei()
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${waitingClientAnchor}`
  const hasTodos = todos.length > 0

  async function extend(todo: CaseClientTodo) {
    setExtending(todo.targetId)
    try {
      const quote = await api.setQuoteValidUntil(todo.targetId, extendedValidUntil(todo.dueOn ?? '', today))
      setTodos((current) =>
        current.map((t) => (t.kind === 'quote' && t.targetId === todo.targetId ? { ...t, dueOn: quote.validUntil, overdue: quote.expired } : t)),
      )
      setNotice(`報價有效期限已延長到 ${formatValidUntil(quote.validUntil)}`)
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

  function reminderMessage(todo: CaseClientTodo): string {
    const link = shareUrl(todo.token ?? '')
    if (todo.kind === 'meeting') {
      return meetingReminderMessage(caseData, meetingTodoMeeting(todo.title), link)
    }
    if (todo.kind === 'selections') {
      return selectionsReminderMessage(caseData, todo.count ?? 0, link)
    }
    if (todo.kind === 'acceptance') {
      return acceptanceReminderMessage(caseData, todo.fixedCount ?? 0, link)
    }
    if (todo.kind === 'settlement') {
      return settlementReminderMessage(caseData, todo.amount ?? 0, link)
    }
    if (todo.kind === 'change_order') {
      return changeOrderReminderMessage(
        caseData,
        { label: todo.title, total: todo.amount ?? 0, replyBy: todo.dueOn ?? '', extraDays: todo.extraDays ?? 0 },
        link,
      )
    }
    return quoteReminderMessage(caseData, { validUntil: todo.dueOn ?? '', expired: todo.overdue }, link)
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
          <li key={`${todo.kind}-${todo.targetId}`} className={todo.overdue ? 'waiting-client__item--overdue' : undefined}>
            <Link className="group__link" to={clientTodoPath(caseData.id, todo)}>
              <span className="group__main">
                <span className="group__title">{actions[todo.kind]}</span>
                <span>{detail(todo)}</span>
                {todo.dueOn && (
                  <span className={todo.overdue ? 'text-danger' : expiresIn(todo, today) !== null ? 'text-warning' : 'muted'}>{dueText(todo, today)}</span>
                )}
                {todo.transferReported && <span className="text-warning">業主已回報匯款，請確認收款</span>}
                <span className={todo.openedAt ? 'muted' : 'text-warning'}>{waitingText(todo)}</span>
                {canRemind(todo, today) && todo.lastRemindedAt && <span className="muted">{remindedOnText(todo.lastRemindedAt, todo.remindCount)}</span>}
              </span>
              <span className="group__aside">
                {todo.amount ? <Money amount={todo.amount} /> : null}
                <span className="chevron" aria-hidden="true">›</span>
              </span>
            </Link>
            {canRemind(todo, today) && (
              <div className="waiting-client__actions">
                <a
                  className="button button--line button--small"
                  href={lineShareUrl(reminderMessage(todo))}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => void recordReminder(todo)}
                >
                  LINE 提醒業主
                </a>
                {canExtend(todo, today) && (
                  <button
                    type="button"
                    className={`button button--small ${todo.overdue ? 'button--primary' : 'button--secondary'}`}
                    disabled={extending !== null}
                    onClick={() => void extend(todo)}
                  >
                    延長 30 天
                  </button>
                )}
              </div>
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
