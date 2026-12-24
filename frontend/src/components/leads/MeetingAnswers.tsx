import { Link } from 'react-router'
import { firstMeetingApi } from '../../api/firstMeeting.ts'
import type { FirstMeeting } from '../../api/types.ts'
import { firstMeetingPath } from '../../lib/agendaPath.ts'
import { answersByKey, answerText, hasAnswer, meetingQuestions } from '../../lib/firstMeeting.ts'
import type { IntakeFact } from '../../lib/intakeLifestyle.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import ProspectFacts from './ProspectFacts.tsx'

function askedAndAnswered(meeting: FirstMeeting): IntakeFact[] {
  const answers = answersByKey(meeting.answers)
  return meetingQuestions(meeting, answers).flatMap((question) => {
    const answer = answers[question.key]
    return hasAnswer(answer) ? [{ title: question.ask, text: answerText(question, answer) }] : []
  })
}

function MeetingAnswers({ caseId }: { caseId: number }) {
  const { value, phase, error, reload } = useLoaded(`first-meeting:${caseId}`, () => firstMeetingApi.get(caseId))
  const answered = value ? askedAndAnswered(value) : []
  return (
    <>
      {phase === 'failed' && <LoadRetryNotice text={error} onRetry={reload} />}
      {answered.length > 0 && <ProspectFacts facts={answered} stacked />}
      <Link className="group__link measure-link" to={firstMeetingPath(caseId)}>
        <span className="group__main">
          <span className="group__title">第一次見面要問的</span>
          {value && <span className="muted">{answered.length > 0 ? `記了 ${answered.length} 題` : '還沒記'}</span>}
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    </>
  )
}

export default MeetingAnswers
