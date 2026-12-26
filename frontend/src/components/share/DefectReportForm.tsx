import { useEffect, useRef, useState, type FormEvent } from 'react'
import { shareDefectsApi } from '../../api/shareDefects.ts'
import type { ShareView } from '../../api/types.ts'
import { blankDefect, defectPhotosKey, defectToSend, forgetDefectDraft, keepDefectDraft, loadDefectDraft, markToSend, maxDefectPhotos, maxDefectRoom, maxDefectText, type DefectDraft } from '../../lib/clientDefects.ts'
import { roomsToInspect } from '../../lib/roomOffers.ts'
import { clearPendingPhotos } from '../../lib/pendingPhotos.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { revealPanel } from '../../lib/reveal.ts'
import { useSignerField } from '../../lib/signerName.ts'
import { useUndoableUpdate } from '../../lib/useUndoableRemoval.ts'
import ChipField from '../ChipField.tsx'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import UndoNotice from '../UndoNotice.tsx'
import MarkablePhoto from './MarkablePhoto.tsx'
import SignerNameField from './SignerNameField.tsx'
import { shareApi } from '../../api/share.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { token: string; rooms: string[]; onUpdated: (view: ShareView) => void; onClose: () => void }

const samePlace = (choice: string, place: string) => choice === place.trim()

function DefectReportForm({ token, rooms, onUpdated, onClose }: Props) {
  const [draft, setDraft] = useState<DefectDraft>(() => loadDefectDraft(token) ?? blankDefect())
  const [photosPending, setPhotosPending] = useState(0)
  const [sent, setSent] = useState(0)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState<'content' | 'name' | null>(null)
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const signer = useSignerField()
  const { photoIds } = draft
  const [mainPhoto, ...otherPhotos] = photoIds
  const set = (patch: Partial<DefectDraft>) => setDraft((current) => ({ ...current, ...patch }))
  const removal = useUndoableUpdate(photoIds, (change) => setDraft((current) => ({ ...current, photoIds: change(current.photoIds) })))
  const empty = draft.description.trim() === '' && photoIds.length === 0
  const contentError = missing === 'content' && empty && photosPending === 0 ? '請拍照，或寫一句哪裡要修' : ''
  const nameError = missing === 'name' && !signer.name.trim() ? '請輸入您的姓名' : ''

  useEffect(() => keepDefectDraft(token, draft, photosPending), [token, draft, photosPending])
  useEffect(() => revealPanel(form.current), [sent])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (empty) {
      setMissing('content')
      return
    }
    if (!signer.name.trim()) {
      setMissing('name')
      return
    }
    setMissing(null)
    setBusy(true)
    try {
      const view = await shareDefectsApi.report(token, defectToSend(draft, signer.name))
      signer.remember(signer.name)
      forgetDefectDraft(token)
      void clearPendingPhotos(defectPhotosKey(token))
      removal.forget()
      setDraft(blankDefect(draft.location))
      setSent((count) => count + 1)
      setError('')
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  return (
    <form ref={form} className="card stack no-print" aria-labelledby="defect-form-title" onSubmit={handleSubmit}>
      <h2 id="defect-form-title">加一處要修的</h2>
      {sent > 0 && (
        <p className="saved-line" role="status">
          ✓ 已送出 {sent} 處，可以接著加下一處
        </p>
      )}
      {mainPhoto !== undefined && (
        <div className="report-photos">
          <MarkablePhoto src={screenUrl(sharePhotoUrl(token, mainPhoto))} mark={markToSend(draft)} onMark={(spot) => set({ mark: { photoId: mainPhoto, ...spot } })} />
          <div className="row">
            <span className="hint">{markToSend(draft) ? '圈好了，點別處可以改' : '點一下照片，圈出要修的地方'}</span>
            <button type="button" className="button button--small button--danger-text" aria-label="移除照片 1" onClick={() => removal.remove(mainPhoto, '照片 1')}>
              移除
            </button>
          </div>
        </div>
      )}
      <PhotoUploader
        key={sent}
        onPendingChange={setPhotosPending}
        upload={(file) => shareApi.uploadSharePhoto(token, file)}
        photoIds={photoIds}
        onChange={(change) => setDraft((current) => ({ ...current, photoIds: change(current.photoIds).slice(0, maxDefectPhotos) }))}
        full={photoIds.length >= maxDefectPhotos}
        addLabel={photoIds.length > 0 ? '再加照片' : '拍照或選照片'}
        persistKey={defectPhotosKey(token)}
        waitingAction="送出"
        tiles={
          <>
            {otherPhotos.map((id, index) => (
              <figure key={id} className="photo-grid__item">
                <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`照片 ${index + 2}`} loading="lazy" />
                <button type="button" className="button button--small button--danger-text" aria-label={`移除照片 ${index + 2}`} onClick={() => removal.remove(id, `照片 ${index + 2}`)}>
                  移除
                </button>
              </figure>
            ))}
          </>
        }
      />
      <UndoNotice removal={removal} />
      <ChipField label="在哪裡" value={draft.location} choices={roomsToInspect(rooms)} ready placeholder="例：主臥窗邊" matches={samePlace} onChange={(location) => set({ location: location.slice(0, maxDefectRoom) })} />
      <label className="field">
        <span>哪裡要修</span>
        <textarea className="input" rows={2} value={draft.description} maxLength={maxDefectText} onChange={(e) => set({ description: e.target.value })} placeholder="例：櫃門關不緊" aria-invalid={contentError ? true : undefined} />
      </label>
      <ErrorText message={contentError} reveal />
      <SignerNameField field={signer} />
      <ErrorText message={nameError || error} reveal />
      <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
        送給設計師
      </button>
      <button type="button" className="button button--quiet" onClick={onClose}>
        {empty && photosPending === 0 ? (sent > 0 ? '都加完了' : '先不加') : '先收起來，晚點再寫'}
      </button>
    </form>
  )
}

export default DefectReportForm
