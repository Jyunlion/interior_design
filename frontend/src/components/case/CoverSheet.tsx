import { useEffect, useRef, useState } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { Case, CaseCoverChoices } from '../../api/types.ts'
import { formatDate } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'

const noCover = 0

type Props = { caseId: number; coverPhotoId?: number; onClose: () => void; onSaved: (caseData: Case) => void }

function CoverSheet({ caseId, coverPhotoId, onClose, onSaved }: Props) {
  const [choices, setChoices] = useState<CaseCoverChoices | null>(null)
  const [unreadable, setUnreadable] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    close.current?.focus()
    api
      .coverChoices(caseId)
      .then(setChoices)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  async function save(photoId: number | null) {
    setBusy(true)
    try {
      onSaved(await api.setCover(caseId, photoId))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉案件封面" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label="案件封面" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">案件封面</h2>
          <button ref={close} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <p className="muted">只有你看得到，業主的連結不會出現。</p>
        <ErrorText reveal message={error} />
        {choices ? (
          <>
            {choices.photos.length > 0 && (
              <div className="segmented" role="group" aria-label="封面怎麼選">
                <button type="button" aria-pressed={choices.mode === 'newest'} className={`segmented__option${choices.mode === 'newest' ? ' segmented__option--active' : ''}`} disabled={busy} onClick={() => void save(null)}>
                  用最新的照片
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
      </section>
    </>
  )
}

export default CoverSheet
