import { type ReactNode, useEffect, useState } from 'react'
import { type AnsweredEntry, type ShownEntry, shownEntries } from '../../lib/answeredEntries.ts'
import type { ClientDoneTask, ClientTodo, DesignDateChange, ShareAppointment, ShareMoney } from '../../api/types.ts'
import { clientTodoEntries, clientTodosTitleId, todoAnchor, waitingForDesigner, type ClientTodoEntry } from '../../lib/clientTodoList.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { groupTodos, todosHeading, restWhen } from '../../lib/todoGroups.ts'
import AppointmentReplyControl from './AppointmentReplyControl.tsx'
import AppointmentSummary from './AppointmentSummary.tsx'
import ClientTaskItem from './ClientTaskItem.tsx'
import ClientTodoRow from './ClientTodoRow.tsx'
import DesignDateChanges from './DesignDateChanges.tsx'
import DoneTaskItem from './DoneTaskItem.tsx'
import PayNow from './PayNow.tsx'
import type { UpdateProps } from './updateProps.ts'
import WaitingForDesigner from './WaitingForDesigner.tsx'
import '../../styles/client-progress.css'

type Props = UpdateProps & {
  todos: ClientTodo[]
  doneTasks?: ClientDoneTask[]
  appointments?: ShareAppointment[]
  designChanges?: DesignDateChange[]
  money?: ShareMoney
  accepted?: boolean
  children?: ReactNode
}

type Group = 'first' | 'rest'

type AnsweredInGroup = AnsweredEntry & { group: Group }

type EntryProps = UpdateProps & { entry: ClientTodoEntry; answered?: string; today: string; onSent: (text: string) => void }

function EntryBody({ token, entry, answered, today, onUpdated, onSent }: EntryProps) {
  if (answered && entry.type !== 'appointment') {
    return (
      <div className="group__item">
        <p className="onsite__status onsite__status--ok" role="status">
          {answered}
        </p>
      </div>
    )
  }
  if (entry.type === 'design_dates') {
    return <DesignDateChanges token={token} changes={entry.changes} onUpdated={onUpdated} onSent={onSent} />
  }
  if (entry.type === 'appointment') {
    return (
      <div className="group__item">
        <span className="client-todos__kind">請您到場</span>
        <AppointmentSummary appointment={entry.appointment} today={today} />
        <AppointmentReplyControl token={token} appointment={entry.appointment} today={today} onUpdated={onUpdated} onSent={onSent} sent={answered} />
      </div>
    )
  }
  return entry.todo.kind === 'task' ? <ClientTaskItem token={token} todo={entry.todo} onUpdated={onUpdated} onSent={onSent} /> : <ClientTodoRow todo={entry.todo} />
}

function ClientTodos({ token, todos, doneTasks = [], appointments = [], designChanges = [], money, accepted = false, children, onUpdated }: Props) {
  const [answered, setAnswered] = useState<AnsweredInGroup[]>([])
  const today = todayInTaipei()
  const entries = clientTodoEntries(todos, appointments, designChanges, today)
  const groups = groupTodos(entries, today, money)
  const [firstKeys] = useState(() => (accepted ? entries : groups.first).map(({ key }) => key))
  const first = firstKeys.flatMap((key) => entries.find((entry) => entry.key === key) ?? [])
  const rest = entries.filter((entry) => !first.includes(entry))
  const urgentKeys = new Set(groups.urgent.map(({ key }) => key))
  const waiting = waitingForDesigner(todos)
  const lastAnswered = answered.at(-1)
  const listedTokens = new Set(entries.flatMap((entry) => (entry.type === 'todo' && entry.todo.token ? [entry.todo.token] : [])))

  useEffect(() => {
    if (lastAnswered) {
      document.getElementById(todoAnchor(lastAnswered.entry.key))?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [lastAnswered])

  function latest(entry: ClientTodoEntry): ClientTodoEntry {
    const appointment = entry.type === 'appointment' && appointments.find(({ id }) => id === entry.appointment.id)
    return appointment ? { ...entry, appointment } : entry
  }

  function shownIn(group: Group, open: ClientTodoEntry[]): ShownEntry[] {
    return shownEntries(open, answered.filter((sent) => sent.group === group))
  }

  const listOf = (group: Group, shown: ShownEntry[]) => (
    <ul className="group client-todos__list">
      {shown.map(({ entry, answered: text }, position) => (
        <li key={entry.key} id={todoAnchor(entry.key)} className={urgentKeys.has(entry.key) ? 'client-todos__urgent' : undefined}>
          <EntryBody
            token={token}
            entry={latest(entry)}
            answered={text}
            today={today}
            onUpdated={onUpdated}
            onSent={(sent) => setAnswered((before) => [...before.filter(({ entry: { key } }) => key !== entry.key), { entry, position, text: sent, group }])}
          />
        </li>
      ))}
    </ul>
  )

  const firstShown = shownIn('first', first)
  const restShown = shownIn('rest', rest)
  const asksNothing = entries.length === 0 && answered.length === 0
  const list = (!asksNothing || !accepted || waiting.length > 0 || doneTasks.length > 0) && (
    <section className="client-todos" aria-label="待您處理">
      {!asksNothing && (
        <h2 id={accepted ? undefined : clientTodosTitleId} tabIndex={-1}>
          {todosHeading(entries)}
        </h2>
      )}
      {firstShown.length > 0 && listOf('first', firstShown)}
      {restShown.length > 0 && (
        <details className="client-todos__fold" open={first.length === 0 || undefined}>
          <summary>
            <span className="client-todos__line">
              <strong>{rest.length > 0 ? `其他 ${rest.length} 件` : '其他'}</strong>
              <span className="client-todos__when">{restWhen(rest, today)}</span>
            </span>
          </summary>
          {listOf('rest', restShown)}
        </details>
      )}
      {asksNothing && !accepted && (
        <p id={clientTodosTitleId} className="muted" tabIndex={-1}>
          目前沒有需要您處理的事。
        </p>
      )}
      {(waiting.length > 0 || doneTasks.length > 0) && (
        <details className="client-todos__quiet" open={(entries.length === 0 && waiting.length > 0) || undefined}>
          <summary>{[waiting.length > 0 && `等設計師 ${waiting.length} 件`, doneTasks.length > 0 && `已完成 ${doneTasks.length} 件`].filter(Boolean).join('・')}</summary>
          <WaitingForDesigner todos={waiting} />
          {doneTasks.length > 0 && (
            <ul className="group">
              {doneTasks.map((task) => (
                <li key={task.id}>
                  <DoneTaskItem token={token} task={task} />
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </section>
  )
  const childrenFirst = accepted && groups.urgent.length === 0
  return (
    <>
      {childrenFirst && children}
      {list}
      {money && <PayNow money={money} listedTokens={listedTokens} />}
      {!childrenFirst && children}
    </>
  )
}

export default ClientTodos
