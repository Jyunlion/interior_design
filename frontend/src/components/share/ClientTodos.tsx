import { useEffect, useState } from 'react'
import { type AnsweredEntry, shownEntries } from '../../lib/answeredEntries.ts'
import type { ClientDoneTask, ClientTodo, DesignDateChange, ShareAppointment, ShareMoney } from '../../api/types.ts'
import { clientTodoEntries, clientTodosTitleId, foldedEntryKeys, todosHeading, waitingForDesigner, type ClientTodoEntry } from '../../lib/clientTodoList.ts'
import { foldedText } from '../../lib/foldedTodos.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { openedKey } from '../../lib/progressVisit.ts'
import { SharedSignerFieldContext, sharedSignerInputId, useSignerField } from '../../lib/signerName.ts'
import AppointmentReplyControl from './AppointmentReplyControl.tsx'
import AppointmentSummary from './AppointmentSummary.tsx'
import ClientTaskItem from './ClientTaskItem.tsx'
import ClientTodoRow from './ClientTodoRow.tsx'
import DesignDateChanges from './DesignDateChanges.tsx'
import DoneTaskItem from './DoneTaskItem.tsx'
import PayNow from './PayNow.tsx'
import SignerNameField from './SignerNameField.tsx'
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
  returnedFrom?: string
}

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

function answersHere(entry: ClientTodoEntry): boolean {
  return entry.type === 'appointment' || (entry.type === 'todo' && entry.todo.kind === 'task')
}

function isReturnedFrom(entry: ClientTodoEntry, returnedFrom: string): boolean {
  return entry.type === 'todo' && Boolean(entry.todo.token) && openedKey('todo', entry.todo.token ?? '') === returnedFrom
}

function ClientTodos({ token, todos, doneTasks = [], appointments = [], designChanges = [], money, accepted = false, returnedFrom = '', onUpdated }: Props) {
  const signer = useSignerField()
  const [answered, setAnswered] = useState<AnsweredEntry[]>([])
  const today = todayInTaipei()
  const entries = clientTodoEntries(todos, appointments, designChanges, today)
  const folded = foldedEntryKeys(entries)
  const waiting = waitingForDesigner(todos)
  const shown = shownEntries(entries, answered)
  const shownTokens = new Set(entries.flatMap((entry) => (entry.type === 'todo' && entry.todo.token && !folded.has(entry.key) ? [entry.todo.token] : [])))
  const lastAnswered = answered.at(-1)
  const [expanded, setExpanded] = useState(() => entries.some((entry) => folded.has(entry.key) && isReturnedFrom(entry, returnedFrom)))

  useEffect(() => {
    if (lastAnswered) {
      document.getElementById(`client-todo-${lastAnswered.entry.key}`)?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [lastAnswered])

  function keepAnswered(added: AnsweredEntry) {
    setAnswered((before) => [...before.filter(({ entry }) => entry.key !== added.entry.key), added])
  }

  function latest(entry: ClientTodoEntry): ClientTodoEntry {
    const appointment = entry.type === 'appointment' && appointments.find(({ id }) => id === entry.appointment.id)
    return appointment ? { ...entry, appointment } : entry
  }

  if (entries.length === 0 && waiting.length === 0 && doneTasks.length === 0 && accepted && answered.length === 0) {
    return null
  }
  return (
    <section className="client-todos" aria-label="待您處理">
      <h2 id={clientTodosTitleId} tabIndex={-1}>
        {folded.size > 0 && !expanded ? todosHeading(entries, folded, today) : '待您處理'}{' '}
        {folded.size > 0 && <span className="client-todos__total">共 {entries.length} 件</span>}
        {folded.size === 0 && entries.length > 0 && <span className="badge badge--attention">{entries.length}</span>}
      </h2>
      {money && <PayNow money={money} shownTokens={shownTokens} />}
      {shown.some(({ entry }) => answersHere(entry)) && (
        <div className="client-todos__signer no-print">
          <SignerNameField field={signer} id={sharedSignerInputId} />
        </div>
      )}
      {shown.length > 0 && (
        <SharedSignerFieldContext.Provider value={{ ...signer, shared: true }}>
          <ul className="group client-todos__list">
            {shown.map(({ entry, answered: text }, position) => (
              <li key={entry.key} id={`client-todo-${entry.key}`} hidden={!expanded && folded.has(entry.key)}>
                <EntryBody token={token} entry={latest(entry)} answered={text} today={today} onUpdated={onUpdated} onSent={(sent) => keepAnswered({ entry, position, text: sent })} />
              </li>
            ))}
          </ul>
        </SharedSignerFieldContext.Provider>
      )}
      {entries.length === 0 && <p className="muted">目前沒有需要您處理的事。</p>}
      {folded.size > 0 && (
        <button type="button" className="button button--secondary no-print" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '只看最急的' : foldedText(entries, folded, today)}
        </button>
      )}
      <WaitingForDesigner todos={waiting} />
      {doneTasks.length > 0 && (
        <details className="client-fold__list">
          <summary>已完成 {doneTasks.length} 件</summary>
          <ul className="group">
            {doneTasks.map((task) => (
              <li key={task.id}>
                <DoneTaskItem token={token} task={task} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

export default ClientTodos
