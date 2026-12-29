import type { ShareCrew } from '../../api/types.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { ApiError } from '../../api/request.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import { asksEveryDay, headingHome, leaveTitle } from '../../lib/leaveSite.ts'
import LeaveCheck from './LeaveCheck.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { crew: Pick<ShareCrew, 'leave' | 'labor' | 'doneAt'>; main: boolean }

function CrewLeave({ token, crew, main, onUpdated }: Props) {
  const signer = useSignerField()
  const { leave, doneAt } = crew
  if (!leave) {
    return null
  }
  const { seen } = leave

  async function answer(last: boolean) {
    const name = signer.name.trim()
    if (!name) {
      throw new ApiError(400, 'invalid', missingNameError(signer))
    }
    const view = await crewShareApi.leaveSite(token, { name, last, seen })
    signer.remember(name)
    onUpdated(view)
  }

  const check = { leave, main, done: doneAt !== null, signer: <SignerNameField field={signer} />, onLeave: answer }
  if (!asksEveryDay(crew) || leave.answer) {
    return <LeaveCheck {...check} />
  }
  return (
    headingHome() && (
      <ShareFold icon={<CrewIcon shape="leave" />} id="crew-leave-title" title={leaveTitle}>
        <LeaveCheck {...check} bare />
      </ShareFold>
    )
  )
}

export default CrewLeave
