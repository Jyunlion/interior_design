import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'

const maxPhotos = 10

type Props = { token: string; crew: ShareCrew; onUpdated: (view: ShareView) => void }

function CrewDone({ token, crew, onUpdated }: Props) {
  const [photoIds, setPhotoIds] = useState<number[]>(crew.photoIds)
  const [note, setNote] = useState('')
  const [name, setName] = useState(crew.confirmedBy || crew.crewName)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)

  if (crew.doneAt) {
    return (
      <section className="stack">
        <h2>完工回報</h2>
        <p className="notice">
          {crew.doneBy} 已於 {formatDateTime(crew.doneAt)} 回報完工
        </p>
        {crew.doneNote && <p className="pre-wrap">{crew.doneNote}</p>}
        {crew.photoIds.length > 0 && (
          <div className="photo-grid">
            {crew.photoIds.map((id) => (
              <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                <img src={thumbUrl(sharePhotoUrl(token, id))} alt="完工照片" loading="lazy" />
              </a>
            ))}
          </div>
        )}
      </section>
    )
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      onUpdated(await api.reportCrewDone(token, { name: name.trim(), note: note.trim(), photoIds }))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit}>
      <h2>完工回報</h2>
      <p className="hint">做完了拍幾張照片回報，設計師會收到通知；不用另外 LINE 傳照片。</p>
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => api.uploadCrewPhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(ids) => setPhotoIds(ids.slice(0, maxPhotos))}
        disabled={photoIds.length >= maxPhotos}
        addLabel={`拍照或選照片（最多 ${maxPhotos} 張）`}
        alt="完工照片"
      />
      <label className="field">
        <span>說明（選填）</span>
        <textarea className="input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：管線已試壓，明天可以封板" />
      </label>
      <label className="field">
        <span>回報人姓名</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      <ErrorText message={error} />
      <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
        回報完工
      </button>
    </form>
  )
}

export default CrewDone
