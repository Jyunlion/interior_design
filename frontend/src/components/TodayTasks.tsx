import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Case } from '../api/types.ts'
import { monthDay } from '../lib/dateText.ts'
import { todayInTaipei } from '../lib/format.ts'
import { foldRows } from '../lib/foldRows.ts'
import { freshReplies, type ReplyFeed } from '../lib/freshReplies.ts'
import { focusIsLost, focusRegion } from '../lib/focus.ts'
import { lazyPage } from '../lib/lazyPage.ts'
import { laterGroups, otherGroup, type HomeGroup, type HomePlace, type HomeItem, type HomeTask } from '../lib/homeTasks.ts'
import { beginRound } from '../lib/taskRound.ts'
import { keysBefore, notesOf, targetKey, taskRows, withPostponed, type Postponed, type PostponedNote, type TaskRow } from '../lib/postponedRows.ts'
import { itemTarget, type SnoozedEntry, type SnoozeTarget } from '../lib/taskSnooze.ts'
import type { HomeTaskList } from '../lib/useHomeTasks.ts'
import HomeTaskRow, { type RowActions } from './HomeTaskRow.tsx'
import '../styles/today-tasks.css'

const FreshReplies = lazyPage(() => import('./FreshReplies.tsx'))

const urgentShown = 3

type Settled = { message: string; shown?: boolean; taskKey?: SnoozeTarget['taskKey'] }

type Props = { cases: Case[]; list: HomeTaskList; notices?: string[]; onReminded: (caseId: number) => void; replies?: ReplyFeed; children?: ReactNode }

function TaskRows({ rows, actions }: { rows: TaskRow[]; actions: RowActions }) {
  return rows.map((row) => <HomeTaskRow key={row.key} row={row} {...actions} />)
}

function shownFirst(rows: TaskRow[]): TaskRow[] {
  return foldRows(rows, urgentShown).first
}

function stillToDo(rows: TaskRow[]): HomeTask[] {
  return rows.flatMap(({ home }) => home ?? [])
}

function UrgentTasks({ rows, actions }: { rows: TaskRow[]; actions: RowActions }) {
  const [all, setAll] = useState(false)
  const first = shownFirst(rows)
  const folded = rows.slice(first.length)
  return (
    <ul className="group today-tasks">
      <TaskRows rows={all ? rows : first} actions={actions} />
      {folded.length > 0 && (
        <li>
          <button type="button" className="today-tasks__toggle today-tasks__toggle--center" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? '收起' : stillToDo(folded).length > 0 ? `還有 ${stillToDo(folded).length} 件` : '看延後的'}
            <span aria-hidden="true">{all ? ' ▴' : ' ▾'}</span>
          </button>
        </li>
      )}
    </ul>
  )
}

type LaterGroupProps = { group: HomeGroup; rows: TaskRow[]; notices?: string[]; open: boolean; onToggle: () => void; actions: RowActions }

function LaterGroup({ group, rows, notices = [], open, onToggle, actions }: LaterGroupProps) {
  const { title, count, tasks } = group
  if (rows.length + notices.length === 1) {
    return <TaskRows rows={rows} actions={actions} />
  }
  const left = tasks.length + notices.length > 0
  return (
    <li>
      <button type="button" className="today-tasks__toggle today-tasks__toggle--group" aria-expanded={open} onClick={onToggle}>
        <span className="group__title">{title}</span>{' '}
        <span className="muted">
          {left ? `${count + notices.length} 件` : '都延後了'}
          <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
        </span>{' '}
        {!open && <span className="muted today-tasks__kinds">{[...tasks.map(({ task }) => task.label), ...notices].join('、')}</span>}
      </button>
      {open && rows.length > 0 && (
        <ul className="today-tasks__group" aria-label={title}>
          <TaskRows rows={rows} actions={actions} />
        </ul>
      )}
    </li>
  )
}

function SnoozedTasks({ snoozed, onUnsnooze }: { snoozed: SnoozedEntry[]; onUnsnooze: (entry: SnoozedEntry) => void }) {
  const [open, setOpen] = useState(false)
  if (snoozed.length === 0) {
    return null
  }
  return (
    <>
      <button type="button" className="today-tasks__snoozed-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        已延後 {snoozed.length} 項
        <span className="today-tasks__snoozed-chevron" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <ul className="group">
          {snoozed.map((entry) => (
            <li key={`${entry.taskKey}|${entry.fingerprint}`} className="today-tasks__row">
              <span className="group__main today-tasks__snoozed-main">
                <span className="group__title">{entry.title}</span>
                {entry.detail && <span className="muted">{entry.detail}</span>}
                <span className="muted">{monthDay(entry.until)} 再提醒</span>
              </span>
              <button type="button" className="today-tasks__snooze" aria-label={`取消延後：${entry.name}`} onClick={() => onUnsnooze(entry)}>
                取消延後
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function focusableOf(section: HTMLElement | null, taskKey: string): HTMLElement | null | undefined {
  const row = section?.querySelector(`[data-task="${taskKey}"]`)
  return row?.querySelector<HTMLElement>('a') ?? row?.querySelector<HTMLElement>('button')
}

function TodayTasks({ cases, list, notices = [], onReminded, replies, children }: Props) {
  const [open, setOpen] = useState<HomeGroup['place'][]>([])
  const [settled, setSettled] = useState<Settled>({ message: '' })
  const [postponed, setPostponed] = useState<Postponed[]>([])
  const section = useRef<HTMLElement>(null)
  const { visible, snoozed, failed, snooze, unsnooze } = list
  const notes = notesOf(postponed, snoozed)
  const rowsIn = (place: HomePlace) => taskRows(visible, notes, place)
  const urgent = rowsIn('now')
  const later = laterGroups(visible, cases, notes.map(({ place }) => place))
  const others = rowsIn('other').length
  const folded = notices.length > 0 && others + notices.length > 1
  const groups = folded && others === 0 ? [...later, otherGroup] : later
  const actions: RowActions = {
    cases,
    today: todayInTaipei(),
    onReminded,
    onSnooze: (...asked) => void postpone(...asked),
    onPutBack: (note) => void putBack(note),
    onOpen: ({ key }) => beginRound({ tasks: visible, cases, openedKey: key }),
  }

  useEffect(() => {
    if (settled.message && focusIsLost()) {
      const row = settled.taskKey && focusableOf(section.current, settled.taskKey)
      if (row) {
        row.focus({ preventScroll: true })
      } else {
        focusRegion(section.current)
      }
    }
  }, [settled])

  async function postpone(home: HomeTask, items: HomeItem[], until: string, within?: string[]) {
    const { task, place, unit } = home
    const targets = items.map((item) => itemTarget(task, item))
    const many = `${items.length} ${unit}「${task.label}」`
    setPostponed((earlier) => withPostponed(earlier, { key: targetKey(targets[0]), taskKey: task.key, place, after: keysBefore(rowsIn(place), task.key), within, targets, many }))
    if (await snooze(home, items, until)) {
      const what = items.length > 1 ? many : `「${items[0].name}」`
      setSettled({ message: `${what}已延後，${monthDay(until)} 再提醒`, taskKey: home.task.key })
    }
  }

  async function bringBack(entry: SnoozedEntry) {
    if (await unsnooze(entry)) {
      setSettled({ message: `「${entry.name}」已放回清單`, taskKey: entry.taskKey, shown: true })
    }
  }

  async function putBack({ entries, name, taskKey }: PostponedNote) {
    const back = await Promise.all(entries.map(unsnooze))
    if (back.every(Boolean)) {
      setSettled({ message: `${entries.length > 1 ? name : `「${name}」`}已放回清單`, taskKey })
    }
  }

  function toggle(place: HomeGroup['place']) {
    setOpen((current) => (current.includes(place) ? current.filter((entry) => entry !== place) : [...current, place]))
  }

  const fresh = replies ? freshReplies({ ...replies, cases, atTop: stillToDo(shownFirst(urgent)), snoozed }) : []
  const listed = visible.length + snoozed.length > 0 || folded
  return (
    <section ref={section} className="stack home-tasks" aria-label={listed ? '今天要做的事' : undefined} hidden={!listed && notices.length === 0 && fresh.length === 0}>
      {listed && <h2 className="section-title">今天要做的事</h2>}
      {fresh.length > 0 && (
        <Suspense fallback={null}>
          <FreshReplies replies={fresh} />
        </Suspense>
      )}
      {urgent.length > 0 && <UrgentTasks rows={urgent} actions={actions} />}
      {groups.length > 0 && (
        <ul className="group" aria-label="不急的事">
          {groups.map((group) => (
            <LaterGroup
              key={group.place}
              group={group}
              rows={rowsIn(group.place)}
              notices={folded && group.place === 'other' ? notices : undefined}
              open={open.includes(group.place)}
              onToggle={() => toggle(group.place)}
              actions={actions}
            />
          ))}
        </ul>
      )}
      <div className="stack" hidden={folded ? !open.includes('other') : notices.length === 0}>
        {children}
      </div>
      {failed && (
        <p className="error-text" role="alert">
          操作失敗，請再試一次。
        </p>
      )}
      <p className={settled.shown && !failed ? 'hint' : 'visually-hidden'} role="status">
        {failed ? '' : settled.message}
      </p>
      <SnoozedTasks snoozed={snoozed} onUnsnooze={(entry) => void bringBack(entry)} />
    </section>
  )
}

export default TodayTasks
