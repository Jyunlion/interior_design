import { useEffect, useRef, useState } from 'react'
import { documentFileUrl, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import { clientPhotoApi } from '../../api/clientPhoto.ts'
import { thumbOf } from '../../api/plans.ts'
import type { ClientPhoto, ClientPhotoChoices, ClientPhotoInput, ClientPhotoSource } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { clientPhotoCaption } from '../../lib/progressPhotos.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import '../../styles/client-photo.css'

const noPhoto = 0

const groups: { source: ClientPhotoSource; title: string }[] = [
  { source: 'scheme', title: '選定的方案' },
  { source: 'finished', title: '完工照' },
  { source: 'site', title: '施工照' },
]

function PhotoGroup({ title, photos, shown, busy, onPick }: { title: string; photos: ClientPhoto[]; shown?: number; busy: boolean; onPick: (id: number) => void }) {
  if (photos.length === 0) {
    return null
  }
  return (
    <section className="stack client-photo__group" aria-label={title}>
      <h3>{title}</h3>
      <div className="photo-grid photo-pick-grid">
        {photos.map((photo, index) => (
          <button key={photo.id} type="button" className={`photo-pick${photo.id === shown ? ' photo-pick--selected' : ''}`} aria-pressed={photo.id === shown} aria-label={`${title} ${index + 1}：${clientPhotoCaption(photo)}`} disabled={busy} onClick={() => onPick(photo.id)}>
            <img src={thumbUrl(photoUrl(photo.id))} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </section>
  )
}

function ClientPhotoPicker({ caseId }: { caseId: number }) {
  const [choices, setChoices] = useState<ClientPhotoChoices | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const preview = useRef<HTMLElement>(null)

  useEffect(() => {
    clientPhotoApi
      .choices(caseId)
      .then(setChoices)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  async function show(input: ClientPhotoInput) {
    setBusy(true)
    setSaved(false)
    try {
      setChoices(await clientPhotoApi.show(caseId, input))
      setSaved(true)
      setError('')
      preview.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  const shown = choices?.shown
  const caption = shown ? clientPhotoCaption(shown) : ''
  return (
    <>
      <ErrorText reveal message={error} />
      {choices ? (
        <>
          <figure ref={preview} className="client-photo">
            {shown ? <img src={screenUrl(photoUrl(shown.id))} alt="業主打開進度頁看到的照片" /> : <p className="client-photo__none">{choices.mode === 'none' ? '進度頁不放照片' : '還沒有適合的照片，進度頁先不放'}</p>}
            <figcaption role="status">
              {saved && '✓ 已更新　'}
              {caption}
            </figcaption>
          </figure>
          <div className="segmented" role="group" aria-label="業主看到的照片怎麼選">
            <button type="button" aria-pressed={choices.mode === 'auto'} className={`segmented__option${choices.mode === 'auto' ? ' segmented__option--active' : ''}`} disabled={busy} onClick={() => void show({ photoId: null })}>
              自動挑選
            </button>
            <button type="button" aria-pressed={choices.mode === 'none'} className={`segmented__option${choices.mode === 'none' ? ' segmented__option--active' : ''}`} disabled={busy} onClick={() => void show({ photoId: noPhoto })}>
              不放照片
            </button>
          </div>
          {groups.map(({ source, title }) => (
            <PhotoGroup key={source} title={title} photos={choices.photos.filter((photo) => photo.source === source)} shown={shown?.id} busy={busy} onPick={(photoId) => void show({ photoId })} />
          ))}
          {choices.drawings.length > 0 && (
            <section className="stack client-photo__group" aria-label="圖面裡的圖片">
              <h3>圖面裡的圖片</h3>
              <div className="photo-grid photo-pick-grid">
                {choices.drawings.map(({ documentId, title, preview }) => (
                  <button key={documentId} type="button" className="photo-pick" aria-label={title} disabled={busy} onClick={() => void show({ documentId })}>
                    <img src={thumbOf(documentFileUrl(documentId), preview)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </section>
          )}
          <PhotoUploader caseId={caseId} addLabel="上傳新照片" inputLabel="上傳給業主看的照片" waitingAction="換照片" onUploaded={(photoId) => void show({ photoId })} />
        </>
      ) : (
        !error && <p className="muted">載入中…</p>
      )}
    </>
  )
}

export default ClientPhotoPicker
