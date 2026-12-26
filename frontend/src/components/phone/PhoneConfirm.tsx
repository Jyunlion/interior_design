import { type ReactNode, useState } from 'react'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import type { CrewAssignment } from '../../api/types.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import '../../styles/phone-confirm.css'
import { errorMessage } from '../../api/request.ts'

type Props = { visitId: number; who: string; byPhone: boolean; onChanged: (saved: CrewAssignment) => void; children: ReactNode }

function PhoneConfirm({ visitId, who, byPhone, onChanged, children }: Props) {
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()

  const save = () =>
    void run(async () => {
      setError('')
      try {
        onChanged(await phoneAgreementsApi.confirm(visitId, !byPhone))
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  return (
    <div className="phone-confirm">
      <div className="phone-confirm__row">
        {children}
        <button type="button" className={`button ${byPhone ? 'button--quiet' : 'button--secondary'} button--small`} aria-label={byPhone ? `復原${who}的電話確認` : `${who}電話確認了`} disabled={busy} onClick={save}>
          {byPhone ? '復原' : '電話確認了'}
        </button>
      </div>
      <ErrorText message={error} />
    </div>
  )
}

export default PhoneConfirm
