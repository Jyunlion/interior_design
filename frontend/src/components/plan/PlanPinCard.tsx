import { useState } from 'react'
import { Link } from 'react-router'
import type { PlanItem, PlanPin } from '../../api/types.ts'
import { kindLabel } from '../../lib/planKinds.ts'
import { itemName, itemPath, type PlanEntry } from '../../lib/planPins.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import PlanFacts from './PlanFacts.tsx'
import { NoteForm } from './PlanPicker.tsx'
import PlanSheet from './PlanSheet.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

type Props = {
  caseId: number
  entry?: PlanEntry
  added?: boolean
  next?: PlanItem
  elsewhere?: string
  busy: boolean
  onClose: () => void
  onMove: (pin: PlanPin) => void
  onNote: (pin: PlanPin, note: string) => Promise<boolean>
  onRemove: (pin: PlanPin) => Promise<unknown>
  onNext: (item: PlanItem) => void
  onAnother: () => void
}

function PlanPinCard({ caseId, entry, added = false, next, elsewhere, busy, onClose, onMove, onNote, onRemove, onNext, onAnother }: Props) {
  const [removing, setRemoving] = useState(false)
  if (!entry) {
    return null
  }
  const { pin, item } = entry
  const link = itemPath(caseId, item)
  return (
    <PlanSheet label={`${pin.number} 號圖釘`} onClose={onClose} heading={<PlanFacts {...entry} elsewhere={elsewhere} />}>
      {added && (
        <p className="plan-added" role="status">
          ✓ 標好了
        </p>
      )}
      {pin.kind === 'punch' && item.photoId && (
        <a className="plan-photo" href={photoUrl(item.photoId)} target="_blank" rel="noreferrer">
          <img src={thumbUrl(photoUrl(item.photoId))} alt={`缺失照片：${item.title}`} />
        </a>
      )}
      {pin.kind === 'photo' && (
        <a className="plan-photo" href={photoUrl(item.id)} target="_blank" rel="noreferrer">
          <img src={thumbUrl(photoUrl(item.id))} alt={item.title} />
        </a>
      )}
      {pin.kind === 'note' && !added && <NoteForm key={pin.note} initial={pin.note} busy={busy} label="改備註" onSave={(note) => onNote(pin, note)} />}
      {removing ? (
        <DeleteConfirm label={`圖釘 ${pin.number}`} consequence={pin.kind === 'note' ? '' : `只拿掉圖釘，${kindLabel(pin.kind)}不會刪除。`} onDelete={() => onRemove(pin)} onCancel={() => setRemoving(false)} />
      ) : (
        <div className="button-row">
          {added && (
            <button type="button" className="button button--primary" onClick={() => (next ? onNext(next) : onAnother())}>
              {next ? `接著標「${itemName(next)}」` : '再標一個'}
            </button>
          )}
          {link && !added && (
            <Link className="button button--secondary button--small" to={link}>
              看{kindLabel(pin.kind)}
            </Link>
          )}
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => onMove(pin)}>
            移動
          </button>
          <button type="button" className="button button--quiet button--small" onClick={() => setRemoving(true)}>
            拿掉
          </button>
        </div>
      )}
    </PlanSheet>
  )
}

export default PlanPinCard
