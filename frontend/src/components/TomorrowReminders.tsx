import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { AppointmentReminder, CrewAssignment, CrewReminder, CrewRequestReminder, DayReminders } from '../api/types.ts'
import { appointmentWhen } from '../lib/appointments.ts'
import {
  appointmentReminderKey,
  appointmentReminderMessage,
  crewReminderKey,
  crewReminderMessage,
  loadReminded,
  saveReminded,
} from '../lib/dayReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { addDays } from '../lib/schedule.ts'
import { lineShareUrl } from '../lib/share.ts'
import AppointmentReplyBadge from './AppointmentReplyBadge.tsx'
import CrewPayQuickEdit from './CrewPayQuickEdit.tsx'
import ErrorText from './ErrorText.tsx'

type RowProps = {
  to: string
  title: string
  detail: string
  warning?: string
  status?: ReactNode
  below?: ReactNode
  reminded: boolean
  who: string
  message: string | null
  busy: boolean
  phone?: string
  onCreateLink: () => void
  onReminded: () => void
}

function ReminderRow({ to, title, detail, warning, status, below, reminded, who, message, busy, phone, onCreateLink, onReminded }: RowProps) {
  return (
    <li className="crew-row">
      <Link className="group__link" to={to}>
        <span className="group__main">
          <span className="group__title">{title}</span>
          <span className="muted">{detail}</span>
          {warning && <span className="text-danger">{warning}</span>}
          {status && <span>{status}</span>}
          {reminded && <span className="reminder-done">✓ 今天已提醒</span>}
        </span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      <span className="crew-row__actions">
        {message ? (
          <a
            className={`button button--small ${reminded ? 'button--secondary' : 'button--line'}`}
            href={lineShareUrl(message)}
            target="_blank"
            rel="noreferrer"
            aria-label={`${reminded ? '再傳' : '用'} LINE 提醒${who}`}
            onClick={onReminded}
          >
            {reminded ? '再傳' : '提醒'}
          </a>
        ) : (
          <button type="button" className="button button--line button--small" disabled={busy} aria-label={`產生連結再提醒${who}`} onClick={onCreateLink}>
            產生連結
          </button>
        )}
        {phone && (
          <a className="button button--secondary button--small" href={`tel:${phone.replace(/[^\d+]/g, '')}`} aria-label={`撥打給${who}`}>
            撥打
          </a>
        )}
      </span>
      {below}
    </li>
  )
}

function TomorrowReminders() {
  const today = todayInTaipei()
  const tomorrow = addDays(today, 1)
  const [data, setData] = useState<DayReminders | null>(null)
  const [crewTokens, setCrewTokens] = useState<Record<number, string>>({})
  const [progressTokens, setProgressTokens] = useState<Record<number, string>>({})
  const [reminded, setReminded] = useState<string[]>(() => loadReminded(today))
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .dayReminders(tomorrow)
      .then(setData)
      .catch(() => setData(null))
  }, [tomorrow])

  if (!data || data.crews.length + data.appointments.length + data.crewRequests.length === 0) {
    return null
  }

  function markReminded(key: string) {
    const next = reminded.includes(key) ? reminded : [...reminded, key]
    setReminded(next)
    saveReminded(today, next)
  }

  async function createLink(key: string, create: () => Promise<void>) {
    setBusy(key)
    try {
      await create()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy('')
  }

  function paySaved(id: number, saved: CrewAssignment) {
    setData((current) => current && { ...current, crews: current.crews.map((entry) => (entry.id === id ? { ...entry, agreedPay: saved.agreedPay, dayRate: saved.dayRate } : entry)) })
  }

  function crewRow(crew: CrewReminder) {
    const key = crewReminderKey(crew)
    const token = crewTokens[crew.id] || crew.shareToken
    const who = crew.crewName || `${crew.trade}師傅`
    return (
      <ReminderRow
        key={key}
        to={`/cases/${crew.caseId}?tab=schedule`}
        title={`${crew.trade}${crew.crewName ? `・${crew.crewName}` : ''}`}
        detail={`${crew.caseName}・師傅進場${crew.confirmedAt ? '・師傅已確認' : ''}`}
        warning={crew.reschedule ? '師傅要求改期，請到排程處理' : undefined}
        below={crew.agreedPay === null && !crew.dayRate ? <CrewPayQuickEdit crew={crew} who={who} onSaved={(saved) => paySaved(crew.id, saved)} /> : undefined}
        reminded={reminded.includes(key)}
        who={who}
        message={token ? crewReminderMessage(crew, token) : null}
        busy={busy === key}
        phone={crew.crewPhone}
        onCreateLink={() =>
          createLink(key, async () => {
            const link = await api.crewAssignmentLink(crew.id)
            setCrewTokens((tokens) => ({ ...tokens, [crew.id]: link.token }))
          })
        }
        onReminded={() => markReminded(key)}
      />
    )
  }

  function appointmentRow(appointment: AppointmentReminder) {
    const key = appointmentReminderKey(appointment)
    const token = progressTokens[appointment.caseId] || appointment.progressToken
    return (
      <ReminderRow
        key={key}
        to={`/cases/${appointment.caseId}?tab=schedule`}
        title={`業主到場：${appointment.title}`}
        detail={[appointment.caseName, appointmentWhen(appointment), appointment.place].filter(Boolean).join('・')}
        status={<AppointmentReplyBadge appointment={appointment} />}
        reminded={reminded.includes(key)}
        who={`業主${appointment.title}`}
        message={token || appointment.agreed ? appointmentReminderMessage(appointment, token) : null}
        busy={busy === key}
        phone={appointment.clientPhone}
        onCreateLink={() =>
          createLink(key, async () => {
            const link = await api.progressLink(appointment.caseId)
            setProgressTokens((tokens) => ({ ...tokens, [appointment.caseId]: link.token }))
          })
        }
        onReminded={() => markReminded(key)}
      />
    )
  }

  function crewRequestRow(request: CrewRequestReminder) {
    return (
      <li key={`crew-request-${request.id}`} className="crew-row">
        <Link className="group__link" to={`/cases/${request.caseId}`}>
          <span className="group__main">
            <span className="group__title">叫料：{[request.item, request.quantity].filter(Boolean).join(' ')}</span>
            <span className="muted">{[request.caseName, request.trade, request.crewName || request.requester].filter(Boolean).join('・')}・明天要</span>
          </span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </Link>
      </li>
    )
  }

  const keys = [...data.appointments.map(appointmentReminderKey), ...data.crews.map(crewReminderKey)]
  const left = keys.filter((key) => !reminded.includes(key)).length

  return (
    <section className="stack" aria-label="明天要提醒的人與要備的料">
      <h2 className="section-title">
        明天{' '}
        {keys.length > 0 && <span className="muted">{left === 0 ? '都提醒過了' : `還有 ${left} 個沒提醒`}</span>}
      </h2>
      <ErrorText message={error} />
      <ul className="group">
        {data.appointments.map(appointmentRow)}
        {data.crews.map(crewRow)}
        {data.crewRequests.map(crewRequestRow)}
      </ul>
    </section>
  )
}

export default TomorrowReminders
