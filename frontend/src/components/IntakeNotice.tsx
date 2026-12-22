import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { intakeApi } from '../api/client.ts'
import type { ClientIntake } from '../api/types.ts'
import { awaitingCase, intakeTitle, longestWaiting, recentlyOpenedUnfilled } from '../lib/clientIntakes.ts'
import { formatShortDateTime, todayInTaipei } from '../lib/format.ts'
import FirstMeetingLink from './leads/FirstMeetingLink.tsx'

function openedText(opened: ClientIntake[]): string {
  if (opened.length === 1) {
    return `${intakeTitle(opened[0])} ${formatShortDateTime(opened[0].lastOpenedAt ?? '')} 看過需求調查，還沒填`
  }
  return `${opened.length} 位新客看過需求調查、還沒填`
}

function IntakeNotice() {
  const [intakes, setIntakes] = useState<ClientIntake[]>([])
  const [now] = useState(() => new Date())

  useEffect(() => {
    intakeApi
      .list()
      .then(setIntakes)
      .catch(() => setIntakes([]))
  }, [])

  const waiting = awaitingCase(intakes)
  const waitedDays = longestWaiting(waiting, todayInTaipei())
  const opened = recentlyOpenedUnfilled(intakes, now)
  return (
    <>
      {waiting.length === 1 && (
        <div className="notice stack">
          <p>
            {intakeTitle(waiting[0])} 填好需求調查了
            {waitedDays > 0 && <strong className="text-warning">，已等 {waitedDays} 天</strong>}
          </p>
          <div className="button-row">
            <FirstMeetingLink intake={waiting[0]} />
            <Link className="button button--secondary button--small" to={`/intakes?open=${waiting[0].id}`}>
              查看
            </Link>
          </div>
        </div>
      )}
      {waiting.length > 1 && (
        <p className="notice notice--action">
          <span>
            {waiting.length} 位新客填好需求調查了
            {waitedDays > 0 && <strong className="text-warning">，最久已等 {waitedDays} 天</strong>}
          </span>
          <Link className="button button--secondary button--small" to="/intakes">
            查看
          </Link>
        </p>
      )}
      {opened.length > 0 && (
        <p className="notice notice--action">
          <span>{openedText(opened)}</span>
          <Link className="button button--secondary button--small" to={opened.length === 1 ? `/intakes?open=${opened[0].id}` : '/intakes'}>
            查看
          </Link>
        </p>
      )}
    </>
  )
}

export default IntakeNotice
