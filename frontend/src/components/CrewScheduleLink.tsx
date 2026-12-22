import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import { crewScheduleMessage } from '../lib/crews.ts'
import { formatShortDateTime } from '../lib/format.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'

type Props = {
  contactId: number
  name: string
  token: string
  lastOpenedAt: string | null
  onChanged: () => void
}

function openedText(lastOpenedAt: string | null): string {
  return lastOpenedAt ? `師傅 ${formatShortDateTime(lastOpenedAt)} 看過行程` : '師傅還沒開行程連結'
}

function CrewScheduleLink({ contactId, name, token, lastOpenedAt, onChanged }: Props) {
  const [created, setCreated] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmingRenew, setConfirmingRenew] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
      setConfirmingRenew(false)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function create() {
    setCreated(true)
    void run(() => api.crewScheduleLink(contactId))
  }

  return (
    <section className="card stack" aria-label="師傅我的行程">
      <h2 className="section-title">我的行程連結</h2>
      <p className="hint">{name}用一個連結看所有案子的進場並確認。不會顯示金額、業主姓名電話或其他師傅的電話。</p>
      {token && <p className="muted">{openedText(lastOpenedAt)}</p>}
      <ErrorText message={error} />
      {!token && (
        <button type="button" className="button button--primary" disabled={busy} onClick={create}>
          產生我的行程連結
        </button>
      )}
      {token && (
        <>
          <ShareActions
            reveal={created}
            token={token}
            title={`傳我的行程給${name}`}
            message={crewScheduleMessage(name, shareUrl(token))}
            previewLabel="預覽師傅畫面"
            onRevoke={() => run(() => api.revokeCrewScheduleLink(contactId))}
          />
          {confirmingRenew ? (
            <div className="notice notice--warning stack">
              <p>重新產生後，舊的行程連結和已訂閱的行事曆都會失效，師傅要重新訂閱。</p>
              <div className="button-row">
                <button type="button" className="button button--secondary button--small" onClick={() => setConfirmingRenew(false)}>
                  取消
                </button>
                <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => run(() => api.crewScheduleLink(contactId))}>
                  確定重新產生
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="button button--quiet button--small" onClick={() => setConfirmingRenew(true)}>
              重新產生連結
            </button>
          )}
        </>
      )}
    </section>
  )
}

export default CrewScheduleLink
