import { useEffect, useState } from 'react'
import { peerShareMessage } from '../../lib/peer.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import FormFold from './FormFold.tsx'
import ShareActions from '../ShareActions.tsx'
import { casesApi } from '../../api/cases.ts'
import { errorMessage } from '../../api/request.ts'

function PeerShareCard({ caseId, caseName }: { caseId: number; caseName: string }) {
  const [token, setToken] = useState<string | null>(null)
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unfolded, setUnfolded] = useState(false)

  useEffect(() => {
    casesApi
      .getPeerLink(caseId)
      .then((link) => setToken(link.token))
      .catch((failure) => {
        setToken('')
        setError(errorMessage(failure))
        setUnfolded(true)
      })
  }, [caseId])

  async function run(action: () => Promise<{ token: string }>) {
    setBusy(true)
    setError('')
    try {
      setToken((await action()).token)
      setOpened(true)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormFold id="case-peer" title="分享給其他設計師" now={token === null || error ? '' : token ? '連結使用中' : '還沒分享'} open={unfolded} onOpen={setUnfolded}>
      <p className="hint">對方看得到報價（含成本）、變更單、收支、排程、日誌與照片，不能修改。請勿傳給業主。</p>
      <ErrorText message={error} />
      {token === null && <p className="muted">載入中…</p>}
      {token && (
        <>
          <ShareActions
            reveal={opened}
            token={token}
            message={peerShareMessage(caseName, shareUrl(token))}
            title="唯讀連結已產生，傳給同業"
            previewLabel="預覽同業畫面"
            onRevoke={busy ? undefined : () => run(() => casesApi.revokePeerLink(caseId))}
          />
          <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => run(() => casesApi.renewPeerLink(caseId))}>
            重新產生連結（舊連結立即失效）
          </button>
        </>
      )}
      {token === '' && (
        <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => run(() => casesApi.createPeerLink(caseId))}>
          產生同業唯讀連結
        </button>
      )}
    </FormFold>
  )
}

export default PeerShareCard
