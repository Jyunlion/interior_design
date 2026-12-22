import type { ClientIntake } from '../../api/types.ts'
import { firstMeetingMessage, intakeTitle } from '../../lib/clientIntakes.ts'
import { lineShareUrl } from '../../lib/share.ts'

function FirstMeetingLink({ intake }: { intake: ClientIntake }) {
  return (
    <a className="button button--line button--small" href={lineShareUrl(firstMeetingMessage(intake))} target="_blank" rel="noreferrer" aria-label={`LINE 約見面：${intakeTitle(intake)}`}>
      LINE 約見面
    </a>
  )
}

export default FirstMeetingLink
