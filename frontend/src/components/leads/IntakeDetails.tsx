import { useState } from 'react'
import { errorMessage, intakeApi, intakePhotoUrl } from '../../api/client.ts'
import type { ClientIntake } from '../../api/types.ts'
import { intakeMessage, intakeSummary, intakeTime } from '../../lib/clientIntakes.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import IntakePhotos from '../IntakePhotos.tsx'
import ShareActions from '../ShareActions.tsx'

export function IntakeAnswers({ intake }: { intake: ClientIntake }) {
  const contact = [intake.phone, intake.address].filter(Boolean).join('，')
  return (
    <div className="stack">
      <p className="muted">{intakeTime(intake)}</p>
      {intake.note && <p className="muted pre-wrap">備註：{intake.note}</p>}
      {intake.submittedAt && (
        <>
          {contact && <p>{contact}</p>}
          {intakeSummary(intake).map((line) => (
            <p key={line} className="pre-wrap">
              {line}
            </p>
          ))}
          <IntakePhotos photoIds={intake.photoIds} referencePhotoIds={intake.referencePhotoIds} srcFor={intakePhotoUrl} />
        </>
      )}
    </div>
  )
}

type Props = { intake: ClientIntake; open: boolean; onChanged: () => void }

function IntakeDetails({ intake, open, onChanged }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <details open={open}>
      <summary>{intake.submittedAt ? '看填寫的需求與連結' : '看連結'}</summary>
      <div className="stack">
        <IntakeAnswers intake={intake} />
        <ErrorText message={error} />
        {intake.status === 'disabled' ? (
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void run(() => intakeApi.enable(intake.id))}>
            重新啟用連結
          </button>
        ) : (
          intake.status !== 'converted' && (
            <ShareActions
              token={intake.token}
              title={intake.submittedAt ? '對方建案前都能再修改' : '傳給對方填寫'}
              message={intakeMessage(intake.label, shareUrl(intake.token), intake.portfolio && shareUrl(intake.portfolio.token))}
              previewLabel="預覽對方畫面"
              onRevoke={busy ? undefined : () => void run(() => intakeApi.disable(intake.id))}
            />
          )
        )}
      </div>
    </details>
  )
}

export default IntakeDetails
