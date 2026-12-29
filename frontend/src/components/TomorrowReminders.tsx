import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { rememberDatesTold } from '../api/crewWeek.ts'
import type { Appointment, AppointmentReminder, CrewAssignment, CrewReminder, DayReminders } from '../api/types.ts'
import { stillOn } from '../lib/appointmentDays.ts'
import { appointmentWhen } from '../lib/appointments.ts'
import { telHref } from '../lib/contactLinks.ts'
import { weekPlanCovers } from '../lib/crewWeekSend.ts'
import {
  appointmentReminderKey,
  appointmentReminderMessage,
  crewReminderKey,
  crewReminderMessage,
  loadReminded,
  saveReminded,
} from '../lib/dayReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { lineShareUrl } from '../lib/share.ts'
import { visitPath } from '../lib/todayAgenda.ts'
import AgendaLink from './AgendaLink.tsx'
import AppointmentReplyBadge from './AppointmentReplyBadge.tsx'
import CrewPayQuickEdit from './CrewPayQuickEdit.tsx'
import ErrorText from './ErrorText.tsx'
import HomeFold from './HomeFold.tsx'
import { casePageApi } from '../api/casePage.ts'
import { visitsApi } from '../api/visits.ts'
import { errorMessage } from '../api/request.ts'
import { addDays } from '../lib/dateText.ts'
import { schedulePath } from '../lib/casePlaces.ts'

type RowProps = {
  to: string
  title: string
  detail: string
  warning?: string
  status?: ReactNode
  below?: ReactNode
  reminded: boolean
  remindedText?: string
  who: string
  message: string | null
  busy: boolean
  phone?: string
  visitId?: number
  onCreateLink?: () => void
  onReminded: () => void
}

function ReminderRow({ to, title, detail, warning, status, below, reminded, remindedText = '今天已提醒', who, message, busy, phone, visitId, onCreateLink, onReminded }: RowProps) {
  return (
    <li className="crew-row">
      <Link className="group__link" to={to}>
        <span className="group__main">
          <span className="group__title">{title}</span>
          <span className="muted">{detail}</span>
          {warning && <span className="text-danger">{warning}</span>}
          {status && <span>{status}</span>}
          {reminded && <span className="reminder-done">✓ {remindedText}</span>}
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
          <button type="button" className="button button--line button--small" disabled={busy} aria-label={`用 LINE 提醒${who}`} onClick={onCreateLink}>
            提醒
          </button>
        )}
        {phone && (
          <a className="button button--secondary button--small" href={telHref(phone)} data-call={visitId && `visit:${visitId}`} aria-label={`撥打給${who}`}>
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
  const [reminded, setReminded] = useState<string[]>(() => loadReminded(today))
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    visitsApi
      .dayReminders(tomorrow)
      .then(setData)
      .catch(() => setData(null))
  }, [tomorrow])

  if (!data || data.crews.length + data.appointments.length === 0) {
    return null
  }

  function markReminded(key: string) {
    const next = reminded.includes(key) ? reminded : [...reminded, key]
    setReminded(next)
    saveReminded(today, next)
  }

  function crewTold(crew: CrewReminder) {
    rememberDatesTold(crew)
    markReminded(crewReminderKey(crew))
  }

  async function linkThenRemind(crew: CrewReminder) {
    const line = window.open('', '_blank')
    setBusy(crewReminderKey(crew))
    try {
      const { token } = await casePageApi.crewAssignmentLink(crew.id)
      setCrewTokens((tokens) => ({ ...tokens, [crew.id]: token }))
      setError('')
      if (line) {
        line.opener = null
        line.location.replace(lineShareUrl(crewReminderMessage(crew, token)))
        crewTold(crew)
      }
    } catch (failure) {
      line?.close()
      setError(errorMessage(failure))
    }
    setBusy('')
  }

  function recordSent({ id }: AppointmentReminder) {
    const keep = ({ sentAt }: Pick<Appointment, 'sentAt'>) =>
      setData((current) => current && { ...current, appointments: current.appointments.map((entry) => (entry.id === id && !entry.intakeId ? { ...entry, sentAt } : entry)) })
    void visitsApi.recordAppointmentSent(id).then(keep, () => undefined)
  }

  function paySaved(id: number, saved: CrewAssignment) {
    setData((current) => current && { ...current, crews: current.crews.map((entry) => (entry.id === id ? { ...entry, agreedPay: saved.agreedPay, dayRate: saved.dayRate } : entry)) })
  }

  const crewReminded = (crew: CrewReminder) => reminded.includes(crewReminderKey(crew)) || weekPlanCovers(crew, today)

  function crewRow(crew: CrewReminder) {
    const key = crewReminderKey(crew)
    const token = crewTokens[crew.id] || crew.shareToken
    const who = crew.crewName || `${crew.trade}師傅`
    return (
      <ReminderRow
        key={key}
        to={schedulePath(crew.caseId, crew.id)}
        title={`${crew.trade}${crew.crewName ? `・${crew.crewName}` : ''}`}
        detail={`${crew.caseName}・師傅進場${crew.confirmedAt ? (crew.confirmedByPhone ? '・電話確認' : '・師傅已確認') : ''}`}
        warning={crew.reschedule ? '師傅要求改期，請到排程處理' : undefined}
        below={crew.agreedPay === null && !crew.dayRate ? <CrewPayQuickEdit crew={crew} who={who} onSaved={(saved) => paySaved(crew.id, saved)} /> : undefined}
        reminded={crewReminded(crew)}
        remindedText={reminded.includes(key) ? undefined : crew.confirmedByPhone ? '電話確認過' : crew.confirmedAt ? '傳過行程，已確認' : '今天已傳行程'}
        who={who}
        message={token ? crewReminderMessage(crew, token) : null}
        busy={busy === key}
        phone={crew.crewPhone}
        visitId={crew.id}
        onCreateLink={() => void linkThenRemind(crew)}
        onReminded={() => crewTold(crew)}
      />
    )
  }

  function movingRow(appointment: AppointmentReminder) {
    const who = appointment.intakeId ? appointment.caseName || '新客' : `${appointment.caseName} 業主`
    return (
      <li key={appointmentReminderKey(appointment)} className="crew-row">
        <Link className="group__link" to={visitPath(appointment)}>
          <span className="group__main">
            <span className="group__title">{appointment.intakeId ? `新客見面：${who}` : `業主到場：${appointment.title}`}</span>
            <span className="muted">{[!appointment.intakeId && appointment.caseName, appointmentWhen(appointment)].filter(Boolean).join('・')}</span>
            <span>
              <AppointmentReplyBadge appointment={appointment} />
            </span>
          </span>
        </Link>
        <span className="crew-row__actions">
          <Link className="button button--secondary button--small" to={visitPath(appointment)} aria-label={`和${who}約新時間`}>
            約新時間
          </Link>
        </span>
      </li>
    )
  }

  function newClientRow(appointment: AppointmentReminder) {
    const key = appointmentReminderKey(appointment)
    const who = appointment.caseName || '新客'
    return (
      <ReminderRow
        key={key}
        to={visitPath(appointment)}
        title={`新客見面：${appointment.caseName || '未命名的新客'}`}
        detail={[appointmentWhen(appointment), appointment.place].filter(Boolean).join('・')}
        reminded={reminded.includes(key)}
        who={who}
        message={appointmentReminderMessage(appointment, '')}
        busy={false}
        phone={appointment.clientPhone}
        onReminded={() => markReminded(key)}
      />
    )
  }

  function appointmentRow(appointment: AppointmentReminder) {
    const key = appointmentReminderKey(appointment)
    return (
      <ReminderRow
        key={key}
        to={visitPath(appointment)}
        title={`業主到場：${appointment.title}`}
        detail={[appointment.caseName, appointmentWhen(appointment), appointment.place].filter(Boolean).join('・')}
        status={<AppointmentReplyBadge appointment={appointment} />}
        below={<AgendaLink caseId={appointment.caseId} name={appointment.caseName} />}
        reminded={reminded.includes(key)}
        who={`業主${appointment.title}`}
        message={appointmentReminderMessage(appointment, appointment.progressToken)}
        busy={false}
        phone={appointment.clientPhone}
        onReminded={() => {
          markReminded(key)
          recordSent(appointment)
        }}
      />
    )
  }

  const going = stillOn(data.appointments)
  const moving = data.appointments.length - going.length
  const who = [...(moving > 0 ? [`${moving} 個約要改時間`] : []), ...going.map(({ caseName, startsAt, intakeId }) => [startsAt, intakeId ? caseName || '新客' : `${caseName} 業主`].filter(Boolean).join(' ')), ...data.crews.map(({ trade, crewName }) => crewName || trade)]
  const left = going.filter((appointment) => !reminded.includes(appointmentReminderKey(appointment))).length + data.crews.filter((crew) => !crewReminded(crew)).length

  return (
    <HomeFold label="明天要提醒的人" title="明天" meta={left === 0 ? (going.length + data.crews.length > 0 ? '都提醒過了' : '') : `還有 ${left} 個沒提醒`} line={who.join('、')}>
      <ErrorText message={error} />
      <ul className="group">
        {data.appointments.map((appointment) => (appointment.moving ? movingRow(appointment) : appointment.intakeId ? newClientRow(appointment) : appointmentRow(appointment)))}
        {data.crews.map(crewRow)}
      </ul>
    </HomeFold>
  )
}

export default TomorrowReminders
