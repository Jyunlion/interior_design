import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, leadApi } from '../../api/client.ts'
import type { Appointment, ClientIntake } from '../../api/types.ts'
import { appointmentWhen } from '../../lib/appointments.ts'
import { intakeTitle, meetingStage, meetingText } from '../../lib/clientIntakes.ts'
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

type UpcomingMeeting = { key: string; startsOn: string; startsAt: string; text: string; to: string }

function intakeMeeting(intake: ClientIntake): UpcomingMeeting {
  return {
    key: `intake-${intake.id}`,
    startsOn: intake.meetingOn ?? '',
    startsAt: intake.meetingAt ?? '',
    text: `${intakeTitle(intake)} ${meetingText(intake)}`,
    to: `/intakes?open=${intake.id}`,
  }
}

function caseMeeting(visit: Appointment): UpcomingMeeting {
  return {
    key: `case-${visit.caseId}`,
    startsOn: visit.startsOn,
    startsAt: visit.startsAt,
    text: `${visit.caseName} ${appointmentWhen(visit)} ${visit.title}`,
    to: `/cases/${visit.caseId}?tab=schedule`,
  }
}

function nextMeetings(intakes: ClientIntake[], visits: Appointment[], today: string): UpcomingMeeting[] {
  const ahead = intakes.filter((intake) => meetingStage(intake, today) === 'ahead' && intake.meetingOn !== today).map(intakeMeeting)
  const ofCases = visits.filter((visit) => visit.prospect && !visit.intakeId).map(caseMeeting)
  const sorted = [...ahead, ...ofCases].sort((a, b) => `${a.startsOn} ${a.startsAt}`.localeCompare(`${b.startsOn} ${b.startsAt}`))
  return sorted.filter((meeting, index) => sorted.findIndex((other) => other.key === meeting.key) === index)
}

type Props = { intakes: ClientIntake[]; visits: Appointment[]; today: string; onDecided: () => void }

function MeetingNotices({ intakes, visits, today, onDecided }: Props) {
  const passed = intakes.filter((intake) => meetingStage(intake, today) === 'passed')
  const later = nextMeetings(intakes, visits, today)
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
