import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { MissingPhotoItem } from '../api/types.ts'
import { type MissingPhotosCrew, missingPhotosText, retakePhotosMessage } from '../lib/missingPhotos.ts'
import { photoListAnchor } from '../lib/photoLists.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'
import '../styles/missing-photos-ask.css'

type Props = {
  crew: MissingPhotosCrew
  items: MissingPhotoItem[]
  proceedLabel: string
  cancelLabel: string
  onProceed: () => void
  onWaived: () => void
  onCancel: () => void
}

function MissingPhotosAsk({ crew, items, proceedLabel, cancelLabel, onProceed, onWaived, onCancel }: Props) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function attempt(work: () => Promise<void>) {
    setBusy(true)
    try {
      await work()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  async function askCrew() {
    setToken((await api.crewAssignmentLink(crew.id)).token)
  }

  async function waiveAll() {
    for (const item of items) {
      await api.setPhotoItemWaived(item.id, true)
    }
    onWaived()
  }

  return (
    <div className="notice notice--warning stack" role="alertdialog" aria-label="照片還沒拍齊">
      <p>
        <strong>{missingPhotosText(crew.trade, items)}</strong>
      </p>
      {!token && (
        <div className="missing-photos-ask__choices">
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void attempt(askCrew)}>
            請師傅補拍
          </button>
          <Link className="button button--secondary button--small" to={`/cases/${crew.caseId}?tab=schedule#${photoListAnchor(crew.id)}`} onClick={onCancel}>
            我自己補拍
          </Link>
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void attempt(waiveAll)}>
            不用拍了
          </button>
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={onProceed}>
            {proceedLabel}
          </button>
        </div>
      )}
      <ErrorText message={error} />
      {token && <ShareActions token={token} title="請師傅補拍" previewLabel="預覽師傅畫面" message={retakePhotosMessage(crew, items, shareUrl(token))} />}
      <button type="button" className="button button--quiet button--small" onClick={onCancel}>
        {token ? '關閉' : cancelLabel}
      </button>
    </div>
  )
}

export default MissingPhotosAsk
