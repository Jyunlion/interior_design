import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { intakeApi } from '../api/client.ts'
import type { ClientIntake } from '../api/types.ts'
import { awaitingCase, intakeTitle, recentlyOpenedUnfilled } from '../lib/clientIntakes.ts'
import { formatShortDateTime } from '../lib/format.ts'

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
  const opened = recentlyOpenedUnfilled(intakes, now)
  return (
    <>
      {waiting.length > 0 && (
        <p className="notice notice--action">
          <span>
            {waiting.length === 1 ? `${intakeTitle(waiting[0])} 填好需求調查了` : `${waiting.length} 位新客填好需求調查了`}
          </span>
          <Link className="button button--secondary button--small" to={waiting.length === 1 ? `/intakes?open=${waiting[0].id}` : '/intakes'}>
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
