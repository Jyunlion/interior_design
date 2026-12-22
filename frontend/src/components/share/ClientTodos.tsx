import { useState } from 'react'
import type { ClientDoneTask, ClientTodo, DesignDateChange, ShareAppointment } from '../../api/types.ts'
import { clientTodoEntries, clientTodosTitleId, foldedEntryKeys, todosHeading, waitingForDesigner, type ClientTodoEntry } from '../../lib/clientTodoList.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { openedKey } from '../../lib/progressVisit.ts'
import { SharedSignerFieldContext, sharedSignerInputId, useSignerField } from '../../lib/signerName.ts'
import AppointmentReplyControl from './AppointmentReplyControl.tsx'
import AppointmentSummary from './AppointmentSummary.tsx'
import ClientTaskItem from './ClientTaskItem.tsx'
import ClientTodoRow from './ClientTodoRow.tsx'
import DesignDateChanges from './DesignDateChanges.tsx'
import DoneTaskItem from './DoneTaskItem.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import WaitingForDesigner from './WaitingForDesigner.tsx'
import '../../styles/client-progress.css'

type Props = UpdateProps & {
  todos: ClientTodo[]
  doneTasks?: ClientDoneTask[]
  appointments?: ShareAppointment[]
  designChanges?: DesignDateChange[]
  accepted?: boolean
  returnedFrom?: string
}

type EntryProps = UpdateProps & { entry: ClientTodoEntry; today: string; onSent: (text: string) => void }

function EntryBody({ token, entry, today, onUpdated, onSent }: EntryProps) {
  if (entry.type === 'design_dates') {
    return <DesignDateChanges token={token} changes={entry.changes} onUpdated={onUpdated} onSent={onSent} />
  }
  if (entry.type === 'appointment') {
    return (
      <div className="group__item">
        <span className="client-todos__kind">請您到場</span>
        <AppointmentSummary appointment={entry.appointment} today={today} />
        <AppointmentReplyControl token={token} appointment={entry.appointment} today={today} onUpdated={onUpdated} onSent={onSent} />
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

function ClientTodos({ token, todos, doneTasks = [], appointments = [], designChanges = [], accepted = false, returnedFrom = '', onUpdated }: Props) {
  const signer = useSignerField()
  const [sent, setSent] = useState('')
  const today = todayInTaipei()
  const entries = clientTodoEntries(todos, appointments, designChanges, today)
  const folded = foldedEntryKeys(entries)
  const waiting = waitingForDesigner(todos)
  const [expanded, setExpanded] = useState(() => entries.some((entry) => folded.has(entry.key) && isReturnedFrom(entry, returnedFrom)))
  if (entries.length === 0 && waiting.length === 0 && doneTasks.length === 0 && accepted && !sent) {
    return null
  }
  return (
    <section className="client-todos" aria-label="待您處理">
      <h2 id={clientTodosTitleId} tabIndex={-1}>
        {folded.size > 0 && !expanded ? todosHeading(entries, folded, today) : '待您處理'}{' '}
        {folded.size > 0 && <span className="client-todos__total">共 {entries.length} 件</span>}
        {folded.size === 0 && entries.length > 0 && <span className="badge badge--attention">{entries.length}</span>}
      </h2>
      {sent && (
        <p className="notice" role="status">
          {sent}
        </p>
      )}
      {entries.some(answersHere) && (
        <div className="client-todos__signer no-print">
          <SignerNameField field={signer} id={sharedSignerInputId} />
        </div>
      )}
      {entries.length === 0 && <p className="muted">目前沒有需要您處理的事。</p>}
      {entries.length > 0 && (
        <SharedSignerFieldContext.Provider value={{ ...signer, shared: true }}>
          <ul className="group client-todos__list">
            {entries.map((entry) => (
              <li key={entry.key} hidden={!expanded && folded.has(entry.key)}>
                <EntryBody token={token} entry={entry} today={today} onUpdated={onUpdated} onSent={setSent} />
              </li>
            ))}
          </ul>
        </SharedSignerFieldContext.Provider>
      )}
      {folded.size > 0 && (
        <button type="button" className="button button--secondary no-print" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '只看最急的' : `還有 ${folded.size} 件`}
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
