import { type ReactNode, useEffect, useState } from 'react'
import { type AnsweredEntry, type ShownEntry, shownEntries } from '../../lib/answeredEntries.ts'
import type { ClientDoneTask, ClientTodo, DesignDateChange, ShareAppointment, ShareMoney } from '../../api/types.ts'
import { clientTodoEntries, clientTodosTitleId, waitingForDesigner, type ClientTodoEntry } from '../../lib/clientTodoList.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { groupTodos, restHeading, restWhen, urgentHeading } from '../../lib/todoGroups.ts'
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

type Group = 'urgent' | 'rest'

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
  const { urgent, rest } = groupTodos(entries, today, money)
  const waiting = waitingForDesigner(todos)
  const lastAnswered = answered.at(-1)
  const urgentTokens = new Set(urgent.flatMap((entry) => (entry.type === 'todo' && entry.todo.token ? [entry.todo.token] : [])))

  useEffect(() => {
    if (lastAnswered) {
      document.getElementById(`client-todo-${lastAnswered.entry.key}`)?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [lastAnswered])

  function latest(entry: ClientTodoEntry): ClientTodoEntry {
    const appointment = entry.type === 'appointment' && appointments.find(({ id }) => id === entry.appointment.id)
    return appointment ? { ...entry, appointment } : entry
  }

  function shownIn(group: Group, open: ClientTodoEntry[]): ShownEntry[] {
    const elsewhere = group === 'urgent' ? rest : urgent
    return shownEntries(open, answered.filter((sent) => sent.group === group && !elsewhere.some(({ key }) => key === sent.entry.key)))
  }

  const listOf = (group: Group, shown: ShownEntry[]) => (
    <ul className="group client-todos__list">
      {shown.map(({ entry, answered: text }, position) => (
        <li key={entry.key} id={`client-todo-${entry.key}`}>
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

  const urgentShown = shownIn('urgent', urgent)
  const restShown = shownIn('rest', rest)
  const nothingLeft = entries.length === 0 && answered.length === 0 && !accepted
  return (
    <>
      {urgentShown.length > 0 && (
        <section className="client-todos client-todos--urgent" aria-labelledby="client-todos-urgent">
          <h2 id="client-todos-urgent">{urgent.length > 0 ? urgentHeading(urgent) : '收到了，謝謝您'}</h2>
          {listOf('urgent', urgentShown)}
        </section>
      )}
      {children}
      {(restShown.length > 0 || nothingLeft || waiting.length > 0 || doneTasks.length > 0) && (
        <section className="client-todos" aria-label="待您處理">
          {restShown.length > 0 && <RestOfTodos open={rest} shown={restShown.length} today={today} accepted={accepted}>{listOf('rest', restShown)}</RestOfTodos>}
          {nothingLeft && (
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
      )}
      {money && <PayNow money={money} shownTokens={urgentTokens} />}
    </>
  )
}

function RestOfTodos({ open, shown, today, accepted, children }: { open: ClientTodoEntry[]; shown: number; today: string; accepted: boolean; children: ReactNode }) {
  const [folds, setFolds] = useState(shown > 1 && !accepted)
  if (shown > 1 && !folds && !accepted) {
    setFolds(true)
  }
  const heading = (
    <h2 id={accepted ? undefined : clientTodosTitleId} tabIndex={-1}>
      {restHeading(open)}
    </h2>
  )
  if (!folds) {
    return (
      <>
        {heading}
        {children}
      </>
    )
  }
  const when = restWhen(open, today)
  return (
    <details className="client-todos__fold">
      <summary>
        <span className="client-todos__line">
          {heading}
          {when && <span className="client-todos__when">{when}</span>}
        </span>
      </summary>
      {children}
    </details>
  )
}

export default ClientTodos
