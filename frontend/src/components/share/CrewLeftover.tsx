import { useState, type FormEvent } from 'react'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import { placedName } from '../../lib/itemSpaces.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import SignerNameField from './SignerNameField.tsx'
import { crewShareApi } from '../../api/crewShare.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'

const maxPhotos = 10

type Props = { token: string; crew: ShareCrew; onUpdated: (view: ShareView) => void }

function CrewLeftover({ token, crew, onUpdated }: Props) {
  const [open, setOpen] = useState(false)
  const [finished, setFinished] = useState<ReadonlySet<string>>(new Set())
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [note, setNote] = useState('')
  const signer = useSignerField()
  const name = signer.name
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const photoRoom = Math.max(0, maxPhotos - crew.photoIds.length)

  if (crew.unfinished.length === 0) {
    return null
  }
  if (!open) {
    return (
      <button type="button" className="button button--primary button--large button--block no-print" onClick={() => setOpen(true)}>
        補完回報
      </button>
    )
  }

  function toggle(key: string, done: boolean) {
    setFinished((current) => {
      const next = new Set(current)
      if (done) {
        next.add(key)
      } else {
        next.delete(key)
      }
      return next
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const itemKeys = crew.unfinished.filter((item) => finished.has(item.key)).map((item) => item.key)
    if (itemKeys.length === 0) {
      setError('請勾選已經補完的項目')
      return
    }
    if (!name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      const view = await crewShareApi.reportCrewLeftoverDone(token, { name: name.trim(), note: note.trim(), photoIds, itemKeys })
      setOpen(false)
      setFinished(new Set())
      setPhotoIds([])
      setNote('')
      setError('')
      signer.remember(name)
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit} aria-label="補完回報">
      <h2>補完回報</h2>
      <fieldset className="crew-checklist">
        <legend>哪些項目補做完了？</legend>
        <ul className="group">
          {crew.unfinished.map((item) => (
            <li key={item.key} className="group__item">
              <label className="checkbox">
                <input type="checkbox" checked={finished.has(item.key)} onChange={(event) => toggle(item.key, event.target.checked)} />
                <span>
                  {placedName(item)}
                  {item.changeOrderNumber > 0 && <span className="muted">（變更單 #{item.changeOrderNumber}）</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {photoRoom > 0 && (
        <PhotoUploader
          onPendingChange={setPhotosPending}
          upload={(file) => crewShareApi.uploadCrewPhoto(token, file)}
          srcFor={(id) => sharePhotoUrl(token, id)}
          photoIds={photoIds}
          onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, photoRoom))}
          full={photoIds.length >= photoRoom}
          addLabel={`拍照或選照片（還能加 ${photoRoom} 張）`}
          alt="補完照片"
        />
      )}
      <label className="field">
        <span>說明（選填）</span>
        <textarea className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：層板已補裝完成" />
      </label>
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
          送出補完回報
        </button>
        <button type="button" className="button button--quiet" onClick={() => setOpen(false)}>
          取消
        </button>
      </div>
    </form>
  )
}

export default CrewLeftover
