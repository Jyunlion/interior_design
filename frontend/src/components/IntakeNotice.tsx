import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { intakeApi } from '../api/client.ts'
import type { ClientIntake } from '../api/types.ts'
import { awaitingCase, intakeTitle } from '../lib/clientIntakes.ts'

function IntakeNotice() {
  const [waiting, setWaiting] = useState<ClientIntake[]>([])

  useEffect(() => {
    intakeApi
      .list()
      .then((intakes) => setWaiting(awaitingCase(intakes)))
      .catch(() => setWaiting([]))
  }, [])

  if (waiting.length === 0) {
    return null
  }
  return (
    <p className="notice notice--action">
      <span>
        {waiting.length === 1 ? `${intakeTitle(waiting[0])} 填好需求調查了` : `${waiting.length} 位新客填好需求調查了`}
      </span>
      <Link className="button button--secondary button--small" to="/intakes">
        查看
      </Link>
    </p>
  )
}

export default IntakeNotice
