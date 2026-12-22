import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, leadApi } from '../api/client.ts'
import type { Case, OpenOverpayment, Payable, StaleLead, StopNotice, TaskSnooze } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { formatSnoozeDate, snoozeFingerprint, snoozeOptions, splitSnoozed } from '../lib/taskSnooze.ts'
import { todayTaskRowId, todayTasks, type TodayFocus, type TodayTask } from '../lib/todayTasks.ts'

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

function SnoozeControl({ task, today, onSnooze }: { task: TodayTask; today: string; onSnooze: (until: string) => void }) {
  const [open, setOpen] = useState(false)
  const options = snoozeOptions(task, today)
  if (options.length === 0) {
    return null
  }
  if (!open) {
    return (
      <button type="button" className="today-tasks__snooze" aria-label={`稍後再提醒：${task.label}`} onClick={() => setOpen(true)}>
        稍後
      </button>
    )
  }
  return (
    <span className="today-tasks__snooze-options" role="group" aria-label="延後到">
      {options.map((option) => (
        <button key={option.label} type="button" className="today-tasks__snooze" aria-label={`${option.label} ${option.date} 再提醒：${task.label}`} onClick={() => onSnooze(option.until)}>
          {option.label} {option.date}
        </button>
      ))}
      <button type="button" className="today-tasks__snooze" aria-label="取消" onClick={() => setOpen(false)}>
        ✕
      </button>
    </span>
  )
}

function TodayTasks({ cases, focus, onFocus }: Props) {
  const [due, setDue] = useState<Payable[]>([])
  const [notices, setNotices] = useState<StopNotice[]>([])
  const [overpayments, setOverpayments] = useState<OpenOverpayment[]>([])
  const [staleLeads, setStaleLeads] = useState<StaleLead[]>([])
  const [snoozes, setSnoozes] = useState<TaskSnooze[]>([])
  const [showSnoozed, setShowSnoozed] = useState(false)
  const [snoozeFailed, setSnoozeFailed] = useState(false)

  useEffect(() => {
    api
      .listDuePayables()
      .then((list) => setDue(Array.isArray(list) ? list : []))
      .catch(() => setDue([]))
    api
      .listStopNotices()
      .then((list) => setNotices(Array.isArray(list) ? list : []))
      .catch(() => setNotices([]))
    api
      .listOpenOverpayments()
      .then((open) => setOverpayments(Array.isArray(open?.items) ? open.items : []))
      .catch(() => setOverpayments([]))
    leadApi
      .stale()
      .then((list) => setStaleLeads(Array.isArray(list) ? list : []))
      .catch(() => setStaleLeads([]))
    api
      .listTaskSnoozes()
      .then((list) => setSnoozes(Array.isArray(list) ? list : []))
      .catch(() => setSnoozes([]))
  }, [])

  const today = todayInTaipei()
  const tasks = todayTasks(cases, due, today, notices, overpayments, staleLeads)
  if (tasks.length === 0) {
    return null
  }
  const { visible, snoozed } = splitSnoozed(tasks, snoozes, today)

  async function snooze(task: TodayTask, until: string) {
    const next = { taskKey: task.key, fingerprint: snoozeFingerprint(task), until }
    try {
      await api.snoozeTask(next)
      setSnoozeFailed(false)
      setSnoozes((current) => [...current.filter((s) => !(s.taskKey === next.taskKey && s.fingerprint === next.fingerprint)), next])
      if (task.focus && task.focus === focus) {
        onFocus(null)
      }
    } catch {
      setSnoozeFailed(true)
    }
  }

  async function unsnooze(task: TodayTask) {
    const target = { taskKey: task.key, fingerprint: snoozeFingerprint(task) }
    try {
      await api.clearTaskSnooze(target)
      setSnoozeFailed(false)
      setSnoozes((current) => current.filter((s) => !(s.taskKey === target.taskKey && s.fingerprint === target.fingerprint)))
    } catch {
      setSnoozeFailed(true)
    }
  }

  return (
    <section className="stack" aria-label="今天要做的事">
      <h2 className="section-title">今天要做的事</h2>
      <ul className="group today-tasks">
        {visible.map((task) => (
          <li key={task.key} className="today-tasks__row">
            {task.to ? (
              <Link className="group__link" to={task.to}>
                <TaskBody task={task} />
              </Link>
            ) : (
              <button
                id={task.focus && todayTaskRowId(task.focus)}
                type="button"
                className={`list__button${focus === task.focus ? ' today-tasks__active' : ''}`}
                aria-pressed={focus === task.focus}
                onClick={() => onFocus(focus === task.focus ? null : (task.focus ?? null))}
              >
                <TaskBody task={task} />
              </button>
            )}
            <SnoozeControl task={task} today={today} onSnooze={(until) => void snooze(task, until)} />
          </li>
        ))}
      </ul>
      {snoozeFailed && (
        <p className="error-text" role="alert">
          操作失敗，請再試一次。
        </p>
      )}
      {snoozed.length > 0 && (
        <>
          <button type="button" className="today-tasks__snoozed-toggle" aria-expanded={showSnoozed} onClick={() => setShowSnoozed(!showSnoozed)}>
            已延後 {snoozed.length} 項
            <span className="today-tasks__snoozed-chevron" aria-hidden="true">
              {showSnoozed ? '▴' : '▾'}
            </span>
          </button>
          {showSnoozed && (
            <ul className="group today-tasks today-tasks--snoozed">
              {snoozed.map(({ task, until }) => (
                <li key={task.key} className="today-tasks__row">
                  <span className="group__main today-tasks__snoozed-main">
                    <span className="group__title">{task.label}</span>
                    {task.detail && <span className="muted">{task.detail}</span>}
                    <span className="muted">{formatSnoozeDate(until)} 再提醒</span>
                  </span>
                  <button type="button" className="today-tasks__snooze" aria-label={`取消延後：${task.label}`} onClick={() => void unsnooze(task)}>
                    取消延後
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

export default TodayTasks
