import { Link } from 'react-router'
import type { MissingPhotoItem } from '../api/types.ts'
import { type MissingPhotosCrew, missingPhotosReasonText, missingPhotosText } from '../lib/missingPhotos.ts'
import { photoListAnchor } from '../lib/photoLists.ts'
import ErrorText from './ErrorText.tsx'
import RetakePhotosShare from './RetakePhotosShare.tsx'
import { useMissingPhotos } from './useMissingPhotos.ts'
import '../styles/missing-photos-ask.css'

type Props = {
  crew: MissingPhotosCrew
  items: MissingPhotoItem[]
  proceedLabel: string
  cancelLabel: string
  onProceed: () => void
  onWaived: () => void
  onAsked?: () => void
  onCancel: () => void
}

function MissingPhotosAsk({ crew, items, proceedLabel, cancelLabel, onProceed, onWaived, onAsked, onCancel }: Props) {
  const { token, busy, error, askCrew, waiveAll } = useMissingPhotos(crew.id, items)
  const reason = missingPhotosReasonText(items)

  return (
    <div className="notice notice--warning stack" role="alertdialog" aria-label="照片還沒拍齊">
      <p>
        <strong>{missingPhotosText(crew.trade, items)}</strong>
      </p>
      {reason && !token && <p className="pre-wrap">{reason}</p>}
      {!token && (
        <div className="missing-photos-ask__choices">
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void askCrew(onAsked)}>
            請師傅補拍
          </button>
          <Link className="button button--secondary button--small" to={`/cases/${crew.caseId}?tab=schedule#${photoListAnchor(crew.id)}`} onClick={onCancel}>
            我自己補拍
          </Link>
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void waiveAll(onWaived)}>
            不用拍了
          </button>
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={onProceed}>
            {proceedLabel}
          </button>
        </div>
      )}
      <ErrorText message={error} />
      {token && <RetakePhotosShare crew={crew} items={items} token={token} />}
      <button type="button" className="button button--quiet button--small" onClick={onCancel}>
        {token ? '關閉' : cancelLabel}
      </button>
    </div>
  )
}

export default MissingPhotosAsk
