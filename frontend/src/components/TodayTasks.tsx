import { useState, type ReactNode } from 'react'
import type { Case } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { laterGroups, otherGroup, urgentTasks, type HomeGroup, type HomeTask } from '../lib/homeTasks.ts'
import { formatSnoozeDate } from '../lib/taskSnooze.ts'
import type { HomeTaskList, SnoozedHomeTask } from '../lib/useHomeTasks.ts'
import type { TodayTask } from '../lib/todayTasks.ts'
import HomeTaskRow, { type RowActions } from './HomeTaskRow.tsx'
import '../styles/today-tasks.css'

const urgentShown = 5

type Props = { cases: Case[]; list: HomeTaskList; notices?: string[]; onReminded: (caseId: number) => void; children?: ReactNode }

function TaskRows({ tasks, actions }: { tasks: HomeTask[]; actions: RowActions }) {
  return tasks.map((home) => <HomeTaskRow key={home.task.key} home={home} {...actions} />)
}

function UrgentTasks({ tasks, actions }: { tasks: HomeTask[]; actions: RowActions }) {
  const [all, setAll] = useState(false)
  const folded = tasks.length > urgentShown + 1 ? tasks.length - urgentShown : 0
  return (
    <ul className="group today-tasks">
      <TaskRows tasks={folded > 0 && !all ? tasks.slice(0, urgentShown) : tasks} actions={actions} />
      {folded > 0 && (
        <li>
          <button type="button" className="today-tasks__toggle today-tasks__toggle--center" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? '收起' : `還有 ${folded} 件要先處理`}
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
      <button type="button" className="today-tasks__toggle" aria-expanded={open} onClick={onToggle}>
        <span className="group__main">
          <span className="group__title">
            {title} {count + notices.length} 件
          </span>
          {!open && <span className="muted today-tasks__kinds">{[...tasks.map(({ task }) => task.label), ...notices].join('、')}</span>}
        </span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && tasks.length > 0 && (
        <ul className="today-tasks__group" aria-label={title}>
          <TaskRows tasks={tasks} actions={actions} />
        </ul>
      )}
    </li>
  )
}

function SnoozedTasks({ snoozed, onUnsnooze }: { snoozed: SnoozedHomeTask[]; onUnsnooze: (task: TodayTask) => void }) {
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
          {snoozed.map(({ task, until }) => (
            <li key={task.key} className="today-tasks__row">
              <span className="group__main today-tasks__snoozed-main">
                <span className="group__title">{task.label}</span>
                {task.detail && <span className="muted">{task.detail}</span>}
                <span className="muted">{formatSnoozeDate(until)} 再提醒</span>
              </span>
              <button type="button" className="today-tasks__snooze" aria-label={`取消延後：${task.label}`} onClick={() => onUnsnooze(task)}>
                取消延後
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function TodayTasks({ cases, list, notices = [], onReminded, children }: Props) {
  const [open, setOpen] = useState<HomeGroup['place'][]>([])
  const { visible, snoozed, failed, snooze, unsnooze } = list
  const urgent = urgentTasks(visible)
  const later = laterGroups(visible, cases)
  const others = later.find(({ place }) => place === 'other')?.tasks.length ?? 0
  const folded = notices.length > 0 && others + notices.length > 1
  const groups = folded && others === 0 ? [...later, otherGroup] : later
  const actions: RowActions = { cases, today: todayInTaipei(), onReminded, onSnooze: (task, until) => void snooze(task, until) }

  function toggle(place: HomeGroup['place']) {
    setOpen((current) => (current.includes(place) ? current.filter((entry) => entry !== place) : [...current, place]))
  }

  const listed = visible.length + snoozed.length > 0 || folded
  return (
    <section className="stack" aria-label={listed ? '今天要做的事' : undefined} hidden={!listed && notices.length === 0}>
      {listed && <h2 className="section-title">今天要做的事</h2>}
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
      <SnoozedTasks snoozed={snoozed} onUnsnooze={(task) => void unsnooze(task)} />
    </section>
  )
}

export default TodayTasks
