import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import { crewStatementMessage } from '../lib/crews.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'

type Props = { contactId: number; name: string; token: string; onChanged: () => void }

function CrewStatementLink({ contactId, name, token, onChanged }: Props) {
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

  return (
    <section className="card stack" aria-label="師傅對帳單">
      <h2 className="section-title">師傅對帳單</h2>
      <p className="hint">
        傳連結給{name}，他可以自己看各案應付、已付金額和付款日，不用再來問。只列付款對象是「{name}」的支出（含工種和備註），不會顯示地址、業主、報價、收據或其他人的款項。
      </p>
      <ErrorText message={error} />
      {!token && (
        <button type="button" className="button button--primary" disabled={busy} onClick={() => run(() => api.crewStatementLink(contactId))}>
          產生對帳連結
        </button>
      )}
      {token && (
        <>
          <ShareActions
            token={token}
            title={`傳對帳單給${name}`}
            message={crewStatementMessage(name, shareUrl(token))}
            previewLabel="預覽師傅畫面"
            onRevoke={() => run(() => api.revokeCrewStatementLink(contactId))}
          />
          {confirmingRenew ? (
            <div className="notice notice--warning stack">
              <p>重新產生後，舊的對帳連結就打不開了。</p>
              <div className="button-row">
                <button type="button" className="button button--secondary button--small" onClick={() => setConfirmingRenew(false)}>
                  取消
                </button>
                <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => run(() => api.crewStatementLink(contactId))}>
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

export default CrewStatementLink
