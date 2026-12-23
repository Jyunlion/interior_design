import { useState } from 'react'
import { Link } from 'react-router'
import type { Case } from '../api/types.ts'
import type { HomeItem, HomeTask } from '../lib/homeTasks.ts'
import { meetsSoon } from '../lib/meetingAgenda.ts'
import { snoozeOptions, type SnoozeOption } from '../lib/taskSnooze.ts'
import type { TaskGroup } from '../lib/todayTasks.ts'
import AgendaLink from './AgendaLink.tsx'
import CaseRemindButton from './CaseRemindButton.tsx'

const remindable: readonly TaskGroup[] = ['remind', 'drawings', 'clientLate']

export type RowActions = {
  cases: Case[]
  today: string
  onSnooze: (home: HomeTask, items: HomeItem[], until: string) => void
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

function ItemRow({ home, item, first, cases, today, onSnooze, onReminded }: { home: HomeTask; item: HomeItem; first: boolean } & RowActions) {
  const [snoozing, setSnoozing] = useState(false)
  const { task, group, unit, items } = home
  const options = snoozeOptions(task, today)
  const several = first && items.length > 1

  return (
    <>
      <ItemLink item={item} />
      {options.length > 0 && (
        <button type="button" className="today-tasks__snooze today-tasks__later" aria-label={snoozing ? '取消' : `稍後再提醒：${item.name}`} onClick={() => setSnoozing(!snoozing)}>
          {snoozing ? '取消' : '稍後'}
        </button>
      )}
      {snoozing && <SnoozeOptions scope={several ? `只延後這一${unit}` : ''} subject={item.name} options={options} onSnooze={(until) => onSnooze(home, [item], until)} />}
      {snoozing && several && <SnoozeOptions scope={`${items.length} ${unit}都延後`} subject={`${items.length} ${unit}，${task.label}`} options={options} onSnooze={(until) => onSnooze(home, items, until)} />}
      <RemindOne group={group} item={item} cases={cases} onReminded={onReminded} />
      {group === 'designSteps' && item.caseId && meetsSoon(item.dueOn, today) && <AgendaLink caseId={item.caseId} name={cases.find(({ id }) => id === item.caseId)?.name ?? item.name} />}
    </>
  )
}

function HomeTaskRow({ home, ...actions }: { home: HomeTask } & RowActions) {
  const [open, setOpen] = useState(false)
  const { task, unit, items } = home
  const [first, ...rest] = items
  return (
    <li className="today-tasks__row" data-task={task.key}>
      <ItemRow key={first.key} home={home} item={first} first {...actions} />
      {rest.length > 0 && (
        <button type="button" className="today-tasks__others" aria-expanded={open} aria-label={`還有 ${rest.length} ${unit}：${task.label}`} onClick={() => setOpen(!open)}>
          還有 {rest.length} {unit}
          <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
        </button>
      )}
      {open && rest.length > 0 && (
        <ul className="today-tasks__more" aria-label={task.label}>
          {rest.map((item) => (
            <li key={item.key} className="today-tasks__row">
              <ItemRow home={home} item={item} first={false} {...actions} />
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
