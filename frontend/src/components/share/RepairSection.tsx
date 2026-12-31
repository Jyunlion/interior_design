import { useState, type FormEvent } from 'react'
import type { RepairRequest, ShareView } from '../../api/types.ts'
import { repairSectionId } from '../../lib/afterAcceptance.ts'
import { roomsToInspect, samePlace } from '../../lib/roomOffers.ts'
import { useSignerField } from '../../lib/signerName.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import CameraTile from '../CameraTile.tsx'
import ChipField from '../ChipField.tsx'
import ErrorText from '../ErrorText.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { formatDate } from '../../lib/format.ts'
import SignerNameField from './SignerNameField.tsx'
import { shareApi } from '../../api/share.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { useSharedSendOnce } from '../../lib/sharedPage.ts'
import { errorMessage } from '../../api/request.ts'

type RepairSectionProps = {
  token: string
  rooms?: string[]
  repairs: RepairRequest[]
  canRepair: boolean
  reporting: boolean
  promptElsewhere?: boolean
  onReportingChange: (reporting: boolean) => void
  onUpdated: (view: ShareView) => void
}

const maxPhotos = 5
const maxRoomLength = 40

function useNameOnOneLine() {
  const signer = useSignerField()
  const [known] = useState(() => signer.name.trim() !== '')
  const [renaming, setRenaming] = useState(false)
  return { ...signer, editing: !known || renaming, edit: () => setRenaming(true) }
}

function RepairForm({ token, rooms, onUpdated, onCancel }: { token: string; rooms: string[]; onUpdated: (view: ShareView) => void; onCancel: () => void }) {
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  const signer = useNameOnOneLine()
  const { name } = signer
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const needed = useFieldError<'description' | 'name'>()
  const sendOnce = useSharedSendOnce()
  const shown = photoIds.length > 0 && location.trim() !== ''
  const sendable = shown || description.trim() !== ''

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!sendable) {
      needed.fail('description', photoIds.length > 0 ? '請選哪個空間，或寫一句發生什麼狀況' : '請寫一句發生什麼狀況，或拍照再選空間')
      return
    }
    if (!name.trim()) {
      needed.fail('name', '請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      signer.remember(name)
      onUpdated(
        await sendOnce((key) => shareApi.reportRepair(token, { location: location.trim(), description: description.trim(), name: name.trim(), photoIds }, key)),
      )
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card repair-form no-print" onSubmit={handleSubmit}>
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => shareApi.uploadSharePhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxPhotos))}
        full={photoIds.length >= maxPhotos}
        startTiles={(onFiles) => <CameraTile onFiles={onFiles} />}
        addLabel={`再加照片（最多 ${maxPhotos} 張）`}
        waitingAction="送出"
        alt="報修照片"
      />
      <ChipField label="哪個空間" value={location} choices={roomsToInspect(rooms)} ready placeholder="例：主臥窗邊" matches={samePlace} onChange={(place) => setLocation(place.slice(0, maxRoomLength))} />
      <label className="field">
        <span>發生什麼狀況{shown && '（選填）'}</span>
        <textarea
          className="input"
          rows={2}
          value={description}
          {...needed.control('description')}
          onChange={(e) => {
            needed.clear('description')
            setDescription(e.target.value)
          }}
          placeholder="例：洗手台下方漏水，櫃子底板濕了"
        />
      </label>
      <ErrorText id={needed.errorId('description')} message={sendable ? '' : needed.message('description')} />
      <SignerNameField field={signer} focused={signer.editing && name.trim() === '' && needed.message('name') !== ''} />
      <ErrorText id={needed.errorId('name')} message={name.trim() ? '' : needed.message('name')} />
      <ErrorText message={error} reveal />
      <button type="submit" className={`button ${sendable ? 'button--primary' : 'button--secondary'}`} disabled={busy || photosPending > 0}>
        送出報修
      </button>
      <button type="button" className="button button--quiet" onClick={onCancel}>
        取消
      </button>
    </form>
  )
}

function RepairList({ token, repairs }: { token: string; repairs: RepairRequest[] }) {
  return (
    <ul className="group">
      {repairs.map((repair) => (
        <li key={repair.id} className="group__item">
          <div className="row">
            <span className="group__title">{repair.location || '報修'}</span>
            <StatusBadge status={repair.status === 'open' ? 'received' : repair.status} />
          </div>
          {repair.description && <p className="pre-wrap">{repair.description}</p>}
          <span className="muted">
            {repair.reporter} {formatDate(repair.createdAt)} 回報
            {repair.handledAt && `，${formatDate(repair.handledAt)} 處理完成`}
          </span>
          <PhotoLinks ids={repair.photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt="報修照片" />
        </li>
      ))}
    </ul>
  )
}

function RepairSection({ token, rooms = [], repairs, canRepair, reporting, promptElsewhere = false, onReportingChange: setReporting, onUpdated }: RepairSectionProps) {
  const showForm = canRepair && reporting
  const showPrompt = canRepair && !reporting && !promptElsewhere
  if (!showForm && !showPrompt && repairs.length === 0) {
    return null
  }
  const open = repairs.filter((repair) => repair.status === 'open')
  const handled = repairs.filter((repair) => repair.status !== 'open')
  return (
    <>
      <h2 id={repairSectionId}>保固報修</h2>
      {showForm && (
        <RepairForm
          token={token}
          rooms={rooms}
          onCancel={() => setReporting(false)}
          onUpdated={(view) => {
            setReporting(false)
            onUpdated(view)
          }}
        />
      )}
      {showPrompt && (
        <div className="stack no-print">
          <p className="hint">拍照說明，設計師會與您聯絡。</p>
          <button type="button" className="button button--secondary" onClick={() => setReporting(true)}>
            我要報修
          </button>
        </div>
      )}
      {open.length > 0 && <RepairList token={token} repairs={open} />}
      {handled.length > 0 && (
        <details className="client-fold__list">
          <summary>已處理 {handled.length} 件</summary>
          <RepairList token={token} repairs={handled} />
        </details>
      )}
    </>
  )
}

export default RepairSection
