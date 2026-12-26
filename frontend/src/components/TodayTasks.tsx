import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Case } from '../api/types.ts'
import { monthDay } from '../lib/dateText.ts'
import { todayInTaipei } from '../lib/format.ts'
import { foldRows } from '../lib/foldRows.ts'
import { freshReplies, type ReplyFeed } from '../lib/freshReplies.ts'
import { focusIsLost, focusRegion } from '../lib/focus.ts'
import { lazyPage } from '../lib/lazyPage.ts'
import { laterGroups, otherGroup, urgentTasks, type HomeGroup, type HomeItem, type HomeTask } from '../lib/homeTasks.ts'
import { beginRound } from '../lib/taskRound.ts'
import type { SnoozedEntry, SnoozeTarget } from '../lib/taskSnooze.ts'
import type { HomeTaskList } from '../lib/useHomeTasks.ts'
import HomeTaskRow, { type RowActions } from './HomeTaskRow.tsx'
import '../styles/today-tasks.css'

const FreshReplies = lazyPage(() => import('./FreshReplies.tsx'))

const urgentShown = 3

type Settled = { message: string; taskKey?: SnoozeTarget['taskKey'] }

type Props = { cases: Case[]; list: HomeTaskList; notices?: string[]; onReminded: (caseId: number) => void; replies?: ReplyFeed; children?: ReactNode }

function TaskRows({ tasks, actions }: { tasks: HomeTask[]; actions: RowActions }) {
  return tasks.map((home) => <HomeTaskRow key={home.task.key} home={home} {...actions} />)
}

function shownFirst(tasks: HomeTask[]): HomeTask[] {
  return foldRows(tasks, urgentShown).first
}

function UrgentTasks({ tasks, actions }: { tasks: HomeTask[]; actions: RowActions }) {
  const [all, setAll] = useState(false)
  const folded = tasks.length - shownFirst(tasks).length
  return (
    <ul className="group today-tasks">
      <TaskRows tasks={all ? tasks : shownFirst(tasks)} actions={actions} />
      {folded > 0 && (
        <li>
          <button type="button" className="today-tasks__toggle today-tasks__toggle--center" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? '收起' : `還有 ${folded} 件`}
            <span aria-hidden="true">{all ? ' ▴' : ' ▾'}</span>
          </button>
        </li>
      )}
    </ul>
  )
}

type LaterGroupProps = { group: HomeGroup; notices?: string[]; open: boolean; onToggle: () => void; actions: RowActions }

function LaterGroup({ group, notices = [], open, onToggle, actions }: LaterGroupProps) {
  const { title, count, tasks } = group
  if (tasks.length + notices.length === 1) {
    return <TaskRows tasks={tasks} actions={actions} />
  }
  return (
    <li>
      <button type="button" className="today-tasks__toggle today-tasks__toggle--group" aria-expanded={open} onClick={onToggle}>
        <span className="group__title">{title}</span>{' '}
        <span className="muted">
          {count + notices.length} 件<span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
        </span>{' '}
        {!open && <span className="muted today-tasks__kinds">{[...tasks.map(({ task }) => task.label), ...notices].join('、')}</span>}
      </button>
      {open && tasks.length > 0 && (
        <ul className="today-tasks__group" aria-label={title}>
          <TaskRows tasks={tasks} actions={actions} />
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

function TodayTasks({ cases, list, notices = [], onReminded, replies, children }: Props) {
  const [open, setOpen] = useState<HomeGroup['place'][]>([])
  const [settled, setSettled] = useState<Settled>({ message: '' })
  const section = useRef<HTMLElement>(null)
  const { visible, snoozed, failed, snooze, unsnooze } = list
  const urgent = urgentTasks(visible)
  const later = laterGroups(visible, cases)
  const others = later.find(({ place }) => place === 'other')?.tasks.length ?? 0
  const folded = notices.length > 0 && others + notices.length > 1
  const groups = folded && others === 0 ? [...later, otherGroup] : later
  const actions: RowActions = {
    cases,
    today: todayInTaipei(),
    onReminded,
    onSnooze: (home, items, until) => void postpone(home, items, until),
    onOpen: ({ key }) => beginRound({ tasks: visible, cases, openedKey: key }),
  }

  useEffect(() => {
    if (settled.message && focusIsLost()) {
      const row = settled.taskKey && section.current?.querySelector<HTMLElement>(`[data-task="${settled.taskKey}"] a`)
      if (row) {
        row.focus({ preventScroll: true })
      } else {
        focusRegion(section.current)
      }
    }
  }, [settled])

  async function postpone(home: HomeTask, items: HomeItem[], until: string) {
    if (await snooze(home, items, until)) {
      const what = items.length > 1 ? `${items.length} ${home.unit}「${home.task.label}」` : `「${items[0].name}」`
      setSettled({ message: `${what}已延後，${monthDay(until)} 再提醒`, taskKey: home.task.key })
    }
  }

  async function bringBack(entry: SnoozedEntry) {
    if (await unsnooze(entry)) {
      setSettled({ message: `「${entry.name}」已放回清單`, taskKey: entry.taskKey })
    }
  }

  function toggle(place: HomeGroup['place']) {
    setOpen((current) => (current.includes(place) ? current.filter((entry) => entry !== place) : [...current, place]))
  }

  const fresh = replies ? freshReplies({ ...replies, cases, atTop: shownFirst(urgent), snoozed }) : []
  const listed = visible.length + snoozed.length > 0 || folded
  return (
    <section ref={section} className="stack home-tasks" aria-label={listed ? '今天要做的事' : undefined} hidden={!listed && notices.length === 0 && fresh.length === 0}>
      {listed && <h2 className="section-title">今天要做的事</h2>}
      {fresh.length > 0 && (
        <Suspense fallback={null}>
          <FreshReplies replies={fresh} />
        </Suspense>
      )}
      {urgent.length > 0 && <UrgentTasks tasks={urgent} actions={actions} />}
      {groups.length > 0 && (
        <ul className="group" aria-label="不急的事">
          {groups.map((group) => (
            <LaterGroup
              key={group.place}
              group={group}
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
      <p className={settled.message && !failed ? 'hint' : 'visually-hidden'} role="status">
        {failed ? '' : settled.message}
      </p>
      <SnoozedTasks snoozed={snoozed} onUnsnooze={(entry) => void bringBack(entry)} />
    </section>
  )
}

export default TodayTasks
