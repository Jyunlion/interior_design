import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { Case, Payable, StopNotice } from '../api/types.ts'
import { todayTasks, type TodayFocus, type TodayTask } from '../lib/todayTasks.ts'

type Props = {
  cases: Case[]
  focus: TodayFocus | null
  onFocus: (focus: TodayFocus | null) => void
}

function TaskBody({ task }: { task: TodayTask }) {
  return (
    <>
      <span className="group__main">
        <span className="group__title">{task.label}</span>
        {task.detail && <span className="muted">{task.detail}</span>}
      </span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </>
  )
}

function TodayTasks({ cases, focus, onFocus }: Props) {
  const [due, setDue] = useState<Payable[]>([])
  const [notices, setNotices] = useState<StopNotice[]>([])

  useEffect(() => {
    api
      .listDuePayables()
      .then((list) => setDue(Array.isArray(list) ? list : []))
      .catch(() => setDue([]))
    api
      .listStopNotices()
      .then((list) => setNotices(Array.isArray(list) ? list : []))
      .catch(() => setNotices([]))
  }, [])

  const tasks = todayTasks(cases, due, undefined, notices)
  if (tasks.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="今天要做的事">
      <h2 className="section-title">今天要做的事</h2>
      <ul className="group today-tasks">
        {tasks.map((task) => (
          <li key={task.key}>
            {task.to ? (
              <Link className="group__link" to={task.to}>
                <TaskBody task={task} />
              </Link>
            ) : (
              <button
                type="button"
                className={`list__button${focus === task.focus ? ' today-tasks__active' : ''}`}
                aria-pressed={focus === task.focus}
                onClick={() => onFocus(focus === task.focus ? null : (task.focus ?? null))}
              >
                <TaskBody task={task} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default TodayTasks
