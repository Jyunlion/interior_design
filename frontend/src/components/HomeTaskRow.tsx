import { useState } from 'react'
import { Link } from 'react-router'
import type { Case } from '../api/types.ts'
import type { HomeItem, HomeTask } from '../lib/homeTasks.ts'
import { snoozeOptions } from '../lib/taskSnooze.ts'
import type { TaskGroup, TodayTask } from '../lib/todayTasks.ts'
import CaseRemindButton from './CaseRemindButton.tsx'

const remindable: readonly TaskGroup[] = ['remind', 'drawings', 'clientLate']

export type RowActions = {
  cases: Case[]
  today: string
  onSnooze: (task: TodayTask, until: string) => void
  onReminded: (caseId: number) => void
}

function ItemLink({ item }: { item: HomeItem }) {
  return (
    <Link className="group__link" to={item.to}>
      <span className="group__main">
        <span className="group__title">{item.title}</span>
        {item.detail && <span className="muted">{item.detail}</span>}
      </span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </Link>
  )
}

function RemindOne({ group, item, cases, onReminded }: { group: TaskGroup; item: HomeItem } & Pick<RowActions, 'cases' | 'onReminded'>) {
  const c = remindable.includes(group) ? cases.find(({ id }) => id === item.caseId) : undefined
  return c?.summary.clientRemindsDue === 1 && !c.summary.clientRemindsExpired ? <CaseRemindButton caseData={c} onReminded={onReminded} /> : null
}

function SnoozeOptions({ home, today, onSnooze, onCancel }: { home: HomeTask; today: string; onSnooze: (until: string) => void; onCancel: () => void }) {
  const { task, items, unit } = home
  return (
    <span className="today-tasks__snooze-options" role="group" aria-label="延後到">
      {items.length > 1 && <span className="muted today-tasks__snooze-scope">{`${items.length} ${unit}都延後`}</span>}
      {snoozeOptions(task, today).map((option) => (
        <button key={option.label} type="button" className="today-tasks__snooze" aria-label={`${option.label} ${option.date} 再提醒：${task.label}`} onClick={() => onSnooze(option.until)}>
          {option.label} {option.date}
        </button>
      ))}
      <button type="button" className="today-tasks__snooze" aria-label="取消" onClick={onCancel}>
        ✕
      </button>
    </span>
  )
}

function HomeTaskRow({ home, cases, today, onSnooze, onReminded }: { home: HomeTask } & RowActions) {
  const [snoozing, setSnoozing] = useState(false)
  const [open, setOpen] = useState(false)
  const { task, group, unit, items } = home
  const [first, ...rest] = items
  return (
    <li className="today-tasks__row">
      <ItemLink item={first} />
      <span className="today-tasks__side">
        {rest.length > 0 && (
          <button type="button" className="today-tasks__snooze today-tasks__others" aria-expanded={open} aria-label={`還有 ${rest.length} ${unit}：${task.label}`} onClick={() => setOpen(!open)}>
            還有 {rest.length} {unit}
          </button>
        )}
        {!snoozing && snoozeOptions(task, today).length > 0 && (
          <button type="button" className="today-tasks__snooze" aria-label={`稍後再提醒：${task.label}`} onClick={() => setSnoozing(true)}>
            稍後
          </button>
        )}
      </span>
      {snoozing && <SnoozeOptions home={home} today={today} onSnooze={(until) => onSnooze(task, until)} onCancel={() => setSnoozing(false)} />}
      <RemindOne group={group} item={first} cases={cases} onReminded={onReminded} />
      {open && (
        <ul className="today-tasks__more" aria-label={task.label}>
          {rest.map((item) => (
            <li key={item.key}>
              <ItemLink item={item} />
              <RemindOne group={group} item={item} cases={cases} onReminded={onReminded} />
            </li>
          ))}
          {task.to && (
            <li>
              <Link className="today-tasks__overview" to={task.to}>
                {task.label}，一起看 ›
              </Link>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

export default HomeTaskRow
