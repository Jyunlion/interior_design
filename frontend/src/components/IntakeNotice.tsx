import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, intakeApi } from '../api/client.ts'
import type { Appointment, ClientIntake } from '../api/types.ts'
import { awaitingCase, intakeTitle, longestWaiting, meetingStage, recentlyOpenedUnfilled } from '../lib/clientIntakes.ts'
import { formatShortDateTime, todayInTaipei } from '../lib/format.ts'
import { addDays } from '../lib/schedule.ts'
import { nextMeetings } from '../lib/nextMeetings.ts'
import HomeFold from './HomeFold.tsx'
import FirstMeetingLink from './leads/FirstMeetingLink.tsx'
import MeetingForm from './leads/MeetingForm.tsx'
import MeetingNotices from './leads/MeetingNotices.tsx'

const meetingHorizonDays = 365

function openedText(opened: ClientIntake[]): string {
  if (opened.length === 1) {
    return `${intakeTitle(opened[0])} ${formatShortDateTime(opened[0].lastOpenedAt ?? '')} 看過需求調查，還沒填`
  }
  return `${opened.length} 位新客看過需求調查、還沒填`
}

type Props = { onWaiting?: (intakeIds: number[]) => void }

function IntakeNotice({ onWaiting }: Props) {
  const [intakes, setIntakes] = useState<ClientIntake[]>([])
  const [visits, setVisits] = useState<Appointment[]>([])
  const [arranging, setArranging] = useState(false)
  const [now] = useState(() => new Date())

  const today = todayInTaipei()

  const load = useCallback(() => {
    intakeApi
      .list()
      .then(setIntakes)
      .catch(() => setIntakes([]))
  }, [])

  useEffect(load, [load])

  useEffect(() => onWaiting?.(awaitingCase(intakes).map(({ id }) => id)), [intakes, onWaiting])

  useEffect(() => {
    api
      .listAppointments(addDays(today, 2), addDays(today, meetingHorizonDays))
      .then(setVisits)
      .catch(() => setVisits([]))
  }, [today])

  const answered = awaitingCase(intakes)
  const waiting = answered.filter((intake) => meetingStage(intake, today) === 'none')
  const waitedDays = longestWaiting(waiting, today)
  const opened = recentlyOpenedUnfilled(intakes, now)
  const passed = answered.filter((intake) => meetingStage(intake, today) === 'passed')
  const later = nextMeetings(answered, visits, today)
  const parts = [
    passed.length > 0 && `${passed.length} 位見過面，要選下一步`,
    waiting.length > 0 && `${waiting.length} 位填好問卷等你約`,
    later.length > 0 && `${later.length} 位約了見面`,
    opened.length > 0 && `${opened.length} 位看過問卷`,
  ].filter((part) => part !== false)
  if (parts.length === 0) {
    return null
  }
  return (
    <HomeFold label="新客" title="新客" line={parts.join('、')}>
      <MeetingNotices passed={passed} later={later} onDecided={load} />
      {waiting.length === 1 && (
        <div className="notice stack">
          <p>
            {intakeTitle(waiting[0])} 填好需求調查了
            {waitedDays > 0 && <strong className="text-warning">，已等 {waitedDays} 天</strong>}
          </p>
          {arranging ? (
            <MeetingForm intake={waiting[0]} onSaved={() => { setArranging(false); load() }} onCancel={() => setArranging(false)} />
          ) : (
            <div className="button-row">
              <FirstMeetingLink intake={waiting[0]} />
              <button type="button" className="button button--secondary button--small" onClick={() => setArranging(true)}>
                約好了
              </button>
              <Link className="button button--secondary button--small" to={`/intakes?open=${waiting[0].id}`}>
                查看
              </Link>
            </div>
          )}
        </div>
      )}
      {waiting.length > 1 && (
        <p className="notice notice--action">
          <span>
            {waiting.length} 位新客填好需求調查了
            {waitedDays > 0 && <strong className="text-warning">，最久已等 {waitedDays} 天</strong>}
            {opened.length > 0 && <span className="muted">；{openedText(opened)}</span>}
          </span>
          <Link className="button button--secondary button--small" to="/intakes">
            查看
          </Link>
        </p>
      )}
      {opened.length > 0 && waiting.length < 2 && (
        <p className="notice notice--action">
          <span>{openedText(opened)}</span>
          <Link className="button button--secondary button--small" to={opened.length === 1 ? `/intakes?open=${opened[0].id}` : '/intakes'}>
            查看
          </Link>
        </p>
      )}
    </HomeFold>
  )
}

export default IntakeNotice
