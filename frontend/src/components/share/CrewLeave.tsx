import type { ShareCrew } from '../../api/types.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { ApiError } from '../../api/request.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import LeaveCheck from './LeaveCheck.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { crew: Pick<ShareCrew, 'leave' | 'doneAt'>; main: boolean }

function CrewLeave({ token, crew: { leave, doneAt }, main, onUpdated }: Props) {
  const signer = useSignerField()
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

  return <LeaveCheck leave={leave} main={main} done={doneAt !== null} signer={<SignerNameField field={signer} />} onLeave={answer} />
}

export default CrewLeave
