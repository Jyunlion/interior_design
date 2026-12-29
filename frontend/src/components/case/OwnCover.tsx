import { useEffect, useState } from 'react'
import type { Case, CaseCoverChoices } from '../../api/types.ts'
import { formatDate } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { casesApi } from '../../api/cases.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import SeenBy from '../SeenBy.tsx'

const noCover = 0

type Props = { caseId: number; coverPhotoId?: number; onSaved: (caseData: Case) => void }

function OwnCover({ caseId, coverPhotoId, onSaved }: Props) {
  const [choices, setChoices] = useState<CaseCoverChoices | null>(null)
  const [unreadable, setUnreadable] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    casesApi
      .coverChoices(caseId)
      .then(setChoices)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  async function save(photoId: number | null) {
    setBusy(true)
    try {
      onSaved(await casesApi.setCover(caseId, photoId))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <p>
        <SeenBy who="me" />
      </p>
      <ErrorText reveal message={error} />
      {choices ? (
        <>
          {choices.photos.length > 0 && (
            <div className="segmented" role="group" aria-label="封面怎麼選">
              <button type="button" aria-pressed={choices.mode === 'auto'} className={`segmented__option${choices.mode === 'auto' ? ' segmented__option--active' : ''}`} disabled={busy} onClick={() => void save(null)}>
                自動挑選
              </button>
              <button type="button" aria-pressed={choices.mode === 'none'} className={`segmented__option${choices.mode === 'none' ? ' segmented__option--active' : ''}`} disabled={busy} onClick={() => void save(noCover)}>
                不放封面
              </button>
            </div>
          )}
          <PhotoUploader caseId={caseId} addLabel="上傳新照片" inputLabel="上傳封面照片" waitingAction="換封面" onUploaded={(id) => void save(id)} />
          {choices.photos.length > 0 && (
            <div className="photo-grid photo-pick-grid" role="group" aria-label="從這個案件的照片選">
              {choices.photos.filter(({ id }) => !unreadable.includes(id)).map(({ id, takenOn }) => (
                <button key={id} type="button" className={`photo-pick${id === coverPhotoId ? ' photo-pick--selected' : ''}`} aria-pressed={id === coverPhotoId} aria-label={`用 ${formatDate(takenOn)} 的照片`} disabled={busy} onClick={() => void save(id)}>
                  <img src={thumbUrl(photoUrl(id))} alt="" loading="lazy" onError={() => setUnreadable((current) => [...current, id])} />
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        !error && <p className="muted">載入中…</p>
      )}
    </>
  )
}

export default OwnCover
