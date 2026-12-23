import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import { changesBeyondNote } from '../../lib/crewChanges.ts'
import { crewReviewState, pastReworkRequest } from '../../lib/crewDoneReview.ts'
import { formatDateTime } from '../../lib/format.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import ReworkRequestFold from '../ReworkRequestFold.tsx'
import { ChangeList } from './CrewContentUpdate.tsx'
import SignerNameField from './SignerNameField.tsx'
import '../../styles/crew-changes.css'

const maxPhotos = 10

type Props = { token: string; crew: ShareCrew; onUpdated: (view: ShareView) => void }

function ReworkDoneForm({ token, crew, onUpdated, onCancel }: Props & { onCancel: () => void }) {
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [note, setNote] = useState('')
  const signer = useSignerField()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(0)
  const photoRoom = Math.max(0, maxPhotos - crew.photoIds.length)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!signer.name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      const view = await api.reportCrewReworkDone(token, { name: signer.name.trim(), note: note.trim(), photoIds })
      signer.remember(signer.name)
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack no-print" onSubmit={handleSubmit} aria-label="補做完成回報">
      {photoRoom > 0 && (
        <PhotoUploader
          onPendingChange={setPending}
          upload={(file) => api.uploadCrewPhoto(token, file)}
          srcFor={(id) => sharePhotoUrl(token, id)}
          photoIds={photoIds}
          onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, photoRoom))}
          disabled={photoIds.length >= photoRoom}
          addLabel={`拍補好的照片（還能加 ${photoRoom} 張）`}
          alt="補做完成照片"
        />
      )}
      <label className="field">
        <span>說明（選填）</span>
        <textarea className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：門檻已重新收邊" />
      </label>
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary button--large" disabled={busy || pending > 0}>
          送出補做完成
        </button>
      </div>
    </form>
  )
}

function CrewRework({ token, crew, onUpdated }: Props) {
  const [open, setOpen] = useState(false)
  const rework = crew.rework
  if (crewReviewState(crew) !== 'rework' || !rework) {
    return null
  }
  const changes = crew.contentUpdate ? changesBeyondNote(crew.contentUpdate, rework.note) : []
  return (
    <section className="notice notice--warning stack crew-rework" aria-label="設計師請您補做">
      <h2>設計師請您補做</h2>
      <p className="muted">{formatDateTime(rework.requestedAt)}</p>
      <p className="pre-wrap">{rework.note}</p>
      {rework.photoIds.length > 0 && (
        <div className="photo-grid photo-grid--whole">
          {rework.photoIds.map((id) => (
            <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt="要補做的地方" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {changes.length > 0 && (
        <div className="crew-rework__changes">
          <p>這些內容也改了，請照新的做：</p>
          <ChangeList sections={changes} />
        </div>
      )}
      {open ? (
        <ReworkDoneForm token={token} crew={crew} onUpdated={onUpdated} onCancel={() => setOpen(false)} />
      ) : (
        <button type="button" className="button button--primary button--large button--block no-print" onClick={() => setOpen(true)}>
          補好了，回報補做完成
        </button>
      )}
    </section>
  )
}

export function DoneReviewNotice({ token, crew }: { token: string; crew: ShareCrew }) {
  const pastRequest = pastReworkRequest(crew)
  return (
    <>
      <DoneReviewStatus crew={crew} />
      {pastRequest && <ReworkRequestFold label="設計師當時要求" rework={pastRequest} photoSrc={(id) => sharePhotoUrl(token, id)} />}
    </>
  )
}

function DoneReviewStatus({ crew }: { crew: ShareCrew }) {
  const state = crewReviewState(crew)
  if (state === 'confirmed' && crew.doneConfirmedAt) {
    return <p className="notice notice--done">設計師已確認完工（{formatDateTime(crew.doneConfirmedAt)}），辛苦了！</p>
  }
  if (state === 'pending' && crew.rework?.doneAt) {
    return (
      <p className="notice">
        {crew.rework.doneBy} 已於 {formatDateTime(crew.rework.doneAt)} 回報補做完成，等設計師確認
      </p>
    )
  }
  return null
}

export default CrewRework
