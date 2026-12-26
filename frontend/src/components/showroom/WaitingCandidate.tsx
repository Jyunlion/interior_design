import { useEffect, useState } from 'react'
import { loadPendingPhotos } from '../../lib/pendingPhotos.ts'
import { photoScopeOf } from '../../lib/quickDrafts.ts'
import { sendAgain } from '../../lib/quickSend.ts'
import type { CandidateDraft } from '../../lib/showroom.ts'
import type { QuickDraft } from '../../lib/quickDrafts.ts'
import { useOnline } from '../../lib/network.ts'

function useKeptPhoto(draftId: string): string {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let shown = ''
    let active = true
    void loadPendingPhotos(photoScopeOf(draftId)).then(([first]) => {
      if (active && first) {
        shown = URL.createObjectURL(first.file)
        setUrl(shown)
      }
    })
    return () => {
      active = false
      URL.revokeObjectURL(shown)
    }
  }, [draftId])
  return url
}

function WaitingCandidate({ draft, title }: { draft: QuickDraft; title: string }) {
  const url = useKeptPhoto(draft.id)
  const online = useOnline()
  const { spec, chosen } = draft.value as CandidateDraft
  return (
    <li className="showroom-sample showroom-sample--waiting">
      {url ? <img className="showroom-sample__photo" src={url} alt={`還沒存好的${title}`} /> : <span className="showroom-sample__photo" />}
      <div className="showroom-sample__label">
        <strong>{spec.trim() || '型號見照片'}</strong>
        {chosen && <span>✓ 業主說就這個</span>}
        {draft.refused ? (
          <>
            <span className="error-text">{draft.refused}</span>
            <button type="button" className="button button--secondary button--small" aria-label={`再試一次：${title}`} onClick={() => sendAgain(draft.id)}>
              再試一次
            </button>
          </>
        ) : (
          <span className="muted">{online ? '儲存中…' : '先留在手機，連上就存'}</span>
        )}
      </div>
    </li>
  )
}

export default WaitingCandidate
