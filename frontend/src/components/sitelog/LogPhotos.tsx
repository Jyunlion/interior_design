import { useContext, useEffect, useRef, useState } from 'react'
import { api, photoUrl } from '../../api/client.ts'
import type { PhotoCaptions } from '../../api/types.ts'
import { DimensionsContext } from '../../lib/dimensionContext.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { scrollBehavior } from '../../lib/reveal.ts'
import { useUndoableUpdate } from '../../lib/useUndoableRemoval.ts'
import DimensionedImage from '../DimensionedImage.tsx'
import PhotoMarkup from '../PhotoMarkup.tsx'
import PhotoUploader, { type PhotoIdsChange } from '../PhotoUploader.tsx'
import UndoNotice from '../UndoNotice.tsx'
import '../../styles/site-log.css'

type Props = {
  caseId?: number
  upload?: (file: File) => Promise<{ id: number }>
  photoIds: number[]
  onChange: (change: PhotoIdsChange) => void
  captions?: PhotoCaptions
  onCaptions?: (change: (captions: PhotoCaptions) => PhotoCaptions) => void
  onPendingChange: (pending: number) => void
  persistKey?: string
  initialFiles?: File[]
  saveFirst?: boolean
}

function LogPhotos({ caseId, upload, photoIds, onChange, captions = {}, onCaptions, ...uploading }: Props) {
  const send = upload ?? ((file: File) => api.uploadPhoto(caseId ?? 0, file))
  const [marking, setMarking] = useState<number | null>(null)
  const { carry } = useContext(DimensionsContext)
  const removal = useUndoableUpdate(photoIds, onChange)
  const strip = useRef<HTMLDivElement>(null)
  const moved = useRef<number | null>(null)
  const several = photoIds.length > 1

  useEffect(() => {
    const figure = moved.current === null ? null : strip.current?.querySelector<HTMLElement>(`[data-photo="${moved.current}"]`)
    moved.current = null
    if (figure) {
      figure.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: scrollBehavior() })
      figure.querySelector<HTMLButtonElement>('.log-photo__move:not(:disabled)')?.focus({ preventScroll: true })
    }
  }, [photoIds])

  function move(id: number, by: -1 | 1) {
    moved.current = id
    onChange((current) => {
      const at = current.indexOf(id)
      const rest = current.filter((other) => other !== id)
      return at < 0 ? current : rest.toSpliced(Math.max(at + by, 0), 0, id)
    })
  }

  async function replaceMarked(marked: number, file: File) {
    const photo = await send(file)
    await carry?.(marked, photo.id)
    onChange((current) => current.map((id) => (id === marked ? photo.id : id)))
    onCaptions?.((current) => ({ ...current, [photo.id]: current[marked] ?? '' }))
    setMarking(null)
  }

  const tiles = photoIds.map((id, index) => (
    <figure key={id} className="photo-grid__item log-photo" data-photo={id}>
      <span className="log-photo__frame">
        <DimensionedImage photoId={id} src={screenUrl(photoUrl(id))} alt={`照片 ${index + 1}`} loading="lazy" />
        {several && (
          <span className="log-photo__count" aria-hidden="true">
            {index + 1}／{photoIds.length}
          </span>
        )}
      </span>
      {onCaptions && (
        <input
          className="log-photo__caption"
          aria-label={`照片 ${index + 1} 的說明`}
          placeholder="寫說明（可不填）"
          maxLength={100}
          value={captions[id] ?? ''}
          onChange={(event) => {
            const text = event.target.value
            onCaptions((current) => ({ ...current, [id]: text }))
          }}
        />
      )}
      <span className="log-photo__actions">
        {several && (
          <>
            <button type="button" className="log-photo__move" aria-label={`照片 ${index + 1} 往前移`} disabled={index === 0} onClick={() => move(id, -1)}>
              ‹
            </button>
            <button type="button" className="log-photo__move" aria-label={`照片 ${index + 1} 往後移`} disabled={index === photoIds.length - 1} onClick={() => move(id, 1)}>
              ›
            </button>
          </>
        )}
        <button type="button" className="button button--small button--quiet log-photo__mark" aria-label={`標註照片 ${index + 1}`} onClick={() => setMarking(id)}>
          標註
        </button>
        <button type="button" className="button button--small button--danger-text" aria-label={`移除照片 ${index + 1}`} onClick={() => removal.remove(id, `照片 ${index + 1}`)}>
          移除
        </button>
      </span>
    </figure>
  ))

  return (
    <div ref={strip} className={`log-photos${photoIds.length === 0 ? ' log-photos--none' : ''}`}>
      <PhotoUploader {...uploading} upload={send} onChange={onChange} tiles={<>{tiles}</>} gridClass="log-photos__strip" camera addLabel="從相簿選" inputLabel="從相簿選照片" />
      <UndoNotice removal={removal} />
      {marking !== null && <PhotoMarkup src={photoUrl(marking)} onClose={() => setMarking(null)} onSave={(file) => replaceMarked(marking, file)} />}
    </div>
  )
}

export default LogPhotos
