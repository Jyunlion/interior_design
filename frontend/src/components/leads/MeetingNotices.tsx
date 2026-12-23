import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, leadApi } from '../../api/client.ts'
import type { ClientIntake } from '../../api/types.ts'
import { intakeTitle, meetingText } from '../../lib/clientIntakes.ts'
import type { UpcomingMeeting } from '../../lib/nextMeetings.ts'
import ErrorText from '../ErrorText.tsx'

type NextStepProps = { intake: ClientIntake; onDecided: () => void }

function NextStepAsk({ intake, onDecided }: NextStepProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function pause() {
    setBusy(true)
    try {
      await leadApi.pause('intake', intake.id, '')
      onDecided()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <div className="notice stack">
      <p>
        {intakeTitle(intake)} {meetingText(intake)}，見過了嗎？選下一步
      </p>
      <ErrorText message={error} />
      <div className="button-row">
        <Link className="button button--primary button--small" to={`/cases/new?intake=${intake.id}`}>
          建立案件
        </Link>
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void pause()}>
          暫不進行
        </button>
        <Link className="button button--quiet button--small" to={`/intakes?open=${intake.id}`}>
          查看
        </Link>
      </div>
    </div>
  )
}

type Props = { passed: ClientIntake[]; later: UpcomingMeeting[]; onDecided: () => void }

function MeetingNotices({ passed, later, onDecided }: Props) {
  return (
    <>
      {passed.map((intake) => (
        <NextStepAsk key={intake.id} intake={intake} onDecided={onDecided} />
      ))}
      {later.length > 0 && (
        <p className="notice notice--action">
          <span>
            {later[0].text}
            {later.length > 1 && `，另有 ${later.length - 1} 位也有約`}
          </span>
          <Link className="button button--secondary button--small" to={later.length === 1 ? later[0].to : '/intakes'}>
            查看
          </Link>
        </p>
      )}
    </>
  )
}

export default MeetingNotices
