import { useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Case } from '../api/types.ts'
import { meetsSoon } from '../lib/agendaPath.ts'
import { totalTitle, type HomeItem, type HomeTask } from '../lib/homeTasks.ts'
import { putBack, keysBefore, type PostponedNote, type TaskRow } from '../lib/postponedRows.ts'
import { snoozeOptions, type SnoozeOption } from '../lib/taskSnooze.ts'
import { monthDay } from '../lib/dateText.ts'
import { longWaitDays, waitedText } from '../lib/waitingSince.ts'
import AgendaLink from './AgendaLink.tsx'
import CaseRemindButton from './CaseRemindButton.tsx'
import type { TaskGroup } from '../lib/taskOrder.ts'

const remindable: readonly TaskGroup[] = ['remind', 'drawings', 'clientLate']

export type RowActions = {
  cases: Case[]
  today: string
  onSnooze: (home: HomeTask, items: HomeItem[], until: string, within?: string[]) => void
  onPutBack: (note: PostponedNote) => void
  onReminded: (caseId: number) => void
  onOpen: (item: HomeItem) => void
}

function opensHere({ metaKey, ctrlKey, shiftKey }: MouseEvent): boolean {
  return !metaKey && !ctrlKey && !shiftKey
}

function ItemLink({ item, title, detail, oldest, alone, onOpen }: { item: HomeItem; title: string; detail: string; oldest: boolean; alone: boolean } & Pick<RowActions, 'onOpen'>) {
  const waited = waitedText(item.waitingDays, oldest || item.count > 1)
  return (
    <Link className="group__link" to={item.to} onClick={(event) => opensHere(event) && onOpen(item)}>
      <span className="group__main">
        <span className="group__title">{title}</span>
        {(waited || detail) && (
          <span className="muted">
            {waited && <span className={(item.waitingDays ?? 0) >= longWaitDays ? 'today-tasks__waited text-warning' : 'today-tasks__waited'}>{waited}</span>}
            {waited && detail && '・'}
            {detail}
          </span>
        )}
      </span>
      {alone && (
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      )}
    </Link>
  )
}

function RemindOne({ group, item, cases, onReminded }: { group: TaskGroup; item: HomeItem } & Pick<RowActions, 'cases' | 'onReminded'>) {
  const c = remindable.includes(group) ? cases.find(({ id }) => id === item.caseId) : undefined
  return c?.summary.clientRemindsDue === 1 && !c.summary.clientRemindsExpired ? <CaseRemindButton caseData={c} onReminded={onReminded} /> : null
}

type OptionsProps = { scope: string; subject: string; options: SnoozeOption[]; onSnooze: (until: string) => void }

function SnoozeOptions({ scope, subject, options, onSnooze }: OptionsProps) {
  return (
    <span className="today-tasks__snooze-options" role="group" aria-label={scope || '延後到'}>
      {scope && <span className="muted today-tasks__snooze-scope">{scope}</span>}
      {options.map((option) => (
        <button key={option.label} type="button" className="today-tasks__snooze" aria-label={`${option.label} ${option.date} 再提醒：${subject}`} onClick={() => onSnooze(option.until)}>
          {option.label} {option.date}
        </button>
      ))}
    </span>
  )
}

function ItemRow({ home, item, first, total, opened, others, cases, today, onSnooze, onReminded, onOpen }: { home: HomeTask; item: HomeItem; first: boolean; total?: string; opened?: boolean; others?: ReactNode } & RowActions) {
  const [snoozing, setSnoozing] = useState(false)
  const { task, group, unit, items } = home
  const options = snoozeOptions(task, today)
  const several = first && items.length > 1
  const caseName = cases.find(({ id }) => id === item.caseId)?.name ?? item.name
  const subject = total ?? item.name
  const longestWait = Math.max(...items.map(({ waitingDays = 0 }) => waitingDays))

  return (
    <>
      <ItemLink item={total ? { ...item, waitingDays: longestWait } : item} title={total ?? item.title} detail={total ? `先看${caseName}` : item.detail} oldest={several} alone={!several} onOpen={onOpen} />
      {others}
      {options.length > 0 && (
        <button type="button" className="today-tasks__snooze today-tasks__later" aria-label={snoozing ? '取消' : `稍後再提醒：${subject}`} onClick={() => setSnoozing(!snoozing)}>
          {snoozing ? '取消' : <span aria-hidden="true">⋯</span>}
        </button>
      )}
      {snoozing && <SnoozeOptions scope={several ? `只延後這一${unit}` : ''} subject={item.name} options={options} onSnooze={(until) => onSnooze(home, [item], until)} />}
      {snoozing && several && <SnoozeOptions scope={`${items.length} ${unit}都延後`} subject={`${items.length} ${unit}，${task.label}`} options={options} onSnooze={(until) => onSnooze(home, items, until)} />}
      {!opened && <RemindOne group={group} item={item} cases={cases} onReminded={onReminded} />}
      {!opened && group === 'designSteps' && item.caseId && meetsSoon(item.dueOn, today) && <AgendaLink caseId={item.caseId} name={caseName} />}
    </>
  )
}

function PostponedText({ note, onPutBack }: { note: PostponedNote } & Pick<RowActions, 'onPutBack'>) {
  return (
    <div className="today-tasks__postponed">
      <span className="group__main">
        <span className="group__title">{note.name}</span>
        <span className="muted">已延後，{monthDay(note.entries[0].until)} 再提醒</span>
      </span>
      <button type="button" className="today-tasks__others" aria-label={`復原：${note.name}`} onClick={() => onPutBack(note)}>
        復原
      </button>
    </div>
  )
}

type OpenedRow = { key: string; item?: HomeItem; note?: PostponedNote }

function openedRows(items: HomeItem[], notes: PostponedNote[]): OpenedRow[] {
  return notes.reduce((rows, note) => putBack(rows, { key: note.key, note }, note.within ?? []), items.map((item): OpenedRow => ({ key: item.key, item })))
}

function OpenTaskRow({ home, notes, onPutBack, ...others }: { home: HomeTask; notes: PostponedNote[] } & RowActions) {
  const [open, setOpen] = useState(false)
  const actions = { ...others, onPutBack }
  const { task, unit, items } = home
  const [first, ...rest] = items
  const total = totalTitle(home)
  const inside = openedRows(total ? items : rest, notes.filter(({ within }) => within))
  return (
    <li className="today-tasks__row" data-task={task.key}>
      {notes.map((note) => !note.within && <PostponedText key={note.key} note={note} onPutBack={onPutBack} />)}
      <ItemRow
        key={first.key}
        home={home}
        item={first}
        first
        total={total}
        opened={open && total !== undefined}
        others={
          rest.length > 0 && (
            <button type="button" className="today-tasks__others" aria-expanded={open} aria-label={total ? `共 ${items.length} ${unit}：${total}` : `還有 ${rest.length} ${unit}：${task.label}`} onClick={() => setOpen(!open)}>
              {total ? '共 ' : <span aria-hidden="true">＋</span>}
              {total ? items.length : rest.length} {unit}
              <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
            </button>
          )
        }
        {...actions}
      />
      {open && inside.length > 0 && (
        <ul className="today-tasks__more" aria-label={total ?? task.label}>
          {inside.map(({ key, item, note }) => (
            <li key={key} className="today-tasks__row">
              {item && <ItemRow home={home} item={item} first={false} {...actions} onSnooze={(from, some, until) => actions.onSnooze(from, some, until, keysBefore(inside, key))} />}
              {note && <PostponedText note={note} onPutBack={onPutBack} />}
            </li>
          ))}
          {task.to && rest.length > 0 && (
            <li>
              <Link className="today-tasks__overview" to={task.to}>
                {total ?? task.label}，一起看 ›
              </Link>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

function HomeTaskRow({ row, ...actions }: { row: TaskRow } & RowActions) {
  const { key, home, notes } = row
  if (home) {
    return <OpenTaskRow home={home} notes={notes} {...actions} />
  }
  return (
    <li className="today-tasks__row" data-task={key}>
      {notes.map((note) => (
        <PostponedText key={note.key} note={note} onPutBack={actions.onPutBack} />
      ))}
    </li>
  )
}

export default HomeTaskRow
