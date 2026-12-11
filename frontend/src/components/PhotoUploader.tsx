import { useState, type ChangeEvent } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../api/client.ts'
import ErrorText from './ErrorText.tsx'
import PhotoMarkup from './PhotoMarkup.tsx'
import { shrinkPhoto } from '../lib/photoResize.ts'

type Props = {
  caseId?: number
  upload?: (file: File) => Promise<{ id: number }>
  srcFor?: (id: number) => string
  photoIds: number[]
  onChange: (photoIds: number[]) => void
  disabled?: boolean
  addLabel?: string
  alt?: string
  markup?: boolean
}

function PhotoUploader({ caseId, upload, srcFor = photoUrl, photoIds, onChange, disabled = false, addLabel = '加入照片', alt = '已上傳照片', markup = upload === undefined }: Props) {
  const send = upload ?? ((file: File) => api.uploadPhoto(caseId ?? 0, file))
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [marking, setMarking] = useState<number | null>(null)

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length === 0) {
      return
    }
    setUploading(true)
    setError('')
    const uploaded: number[] = []
    try {
      for (const file of files) {
        const photo = await send(await shrinkPhoto(file))
        uploaded.push(photo.id)
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setUploading(false)
      onChange([...photoIds, ...uploaded])
    }
  }

  return (
    <div className="stack">
      <div className="photo-grid">
        {photoIds.map((id) => (
          <figure key={id} className="photo-grid__item">
            <img src={thumbUrl(srcFor(id))} alt={alt} loading="lazy" />
            {!disabled && (
              <span className="photo-grid__actions">
                {markup && (
                  <button type="button" className="button button--small button--quiet" onClick={() => setMarking(id)}>
                    標註
                  </button>
                )}
                <button type="button" className="button button--small button--danger-text" onClick={() => onChange(photoIds.filter((p) => p !== id))}>
                  移除
                </button>
              </span>
            )}
          </figure>
        ))}
      </div>
      {!disabled && (
        <label className="button button--secondary">
          {uploading ? '上傳中…' : addLabel}
          <input className="visually-hidden" type="file" accept="image/*" multiple onChange={handleFiles} disabled={uploading} />
        </label>
      )}
      <ErrorText message={error} />
      {marking !== null && (
        <PhotoMarkup
          src={srcFor(marking)}
          onClose={() => setMarking(null)}
          onSave={async (file) => {
            const photo = await send(file)
            onChange(photoIds.map((id) => (id === marking ? photo.id : id)))
            setMarking(null)
          }}
        />
      )}
    </div>
  )
}

export default PhotoUploader
