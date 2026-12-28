import { useEffect, useRef, useState } from 'react'
import { clientPhotoApi } from '../../api/clientPhoto.ts'
import { thumbOf } from '../../api/plans.ts'
import type { ClientPhoto, ClientPhotoChoices, ClientPhotoInput, ClientPhotoSource } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { clientPhotoCaption } from '../../lib/progressPhotos.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import ClientCoverWords, { type CoverWords } from './ClientCoverWords.tsx'
import '../../styles/client-photo.css'
import { documentFileUrl, photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { glideTo } from '../../lib/reveal.ts'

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

function savedWords({ title, words, shown }: ClientPhotoChoices): CoverWords {
  return { title, words, caption: shown?.caption ?? '' }
}

function ClientPhotoPicker({ caseId }: { caseId: number }) {
  const [choices, setChoices] = useState<ClientPhotoChoices | null>(null)
  const [typed, setTyped] = useState<CoverWords | null>(null)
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

  async function update(send: () => Promise<ClientPhotoChoices>, keep: (typed: CoverWords, after: ClientPhotoChoices) => CoverWords | null): Promise<boolean> {
    setBusy(true)
    setSaved(false)
    try {
      const after = await send()
      setChoices(after)
      setTyped((before) => before && keep(before, after))
      setSaved(true)
      setError('')
      glideTo(preview.current, { block: 'center' })
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const show = (input: ClientPhotoInput) => update(() => clientPhotoApi.show(caseId, input), (before, after) => ({ ...before, caption: after.shown?.id === shown?.id ? before.caption : (after.shown?.caption ?? '') }))
  const saveWords = (words: CoverWords) => update(() => clientPhotoApi.write(caseId, { ...words, captionPhotoId: shown && shown.source !== 'scheme' ? shown.id : noPhoto }), () => null)

  const shown = choices?.shown
  const words = typed ?? (choices ? savedWords(choices) : { title: '', words: '', caption: '' })
  const caption = shown ? clientPhotoCaption({ ...shown, caption: words.caption.trim() }) : ''
  return (
    <>
      <ErrorText reveal message={error} />
      {choices ? (
        <>
          <figure ref={preview} className="client-photo" aria-label="業主打開時的樣子">
            {shown ? <img src={screenUrl(photoUrl(shown.id))} alt="業主打開進度頁看到的照片" /> : <p className="client-photo__none">{choices.mode === 'none' ? '進度頁不放照片' : '還沒有適合的照片，進度頁先不放'}</p>}
            <figcaption>
              <span className="client-photo__plate">
                <strong>{words.title.trim() || choices.caseName}</strong>
                {caption && <span>{caption}</span>}
              </span>
              {words.words.trim() && <span>{words.words.trim()}</span>}
            </figcaption>
          </figure>
          <p role="status" className="client-photo__saved">
            {saved && !typed && '✓ 已更新'}
          </p>
          <ClientCoverWords
            choices={choices}
            words={words}
            saved={savedWords(choices)}
            busy={busy}
            onChange={(changed) => {
              setTyped(changed)
              setSaved(false)
            }}
            onSave={() => saveWords(words)}
          />
          <h3 className="client-photo__heading">照片</h3>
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
