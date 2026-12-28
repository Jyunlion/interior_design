import { useState } from 'react'
import { inspirationsApi } from '../../api/inspirations.ts'
import { portfolioApi, portfolioPhotoUrl } from '../../api/portfolio.ts'
import type { Inspiration, PairablePhoto } from '../../api/types.ts'
import { groupPairablePhotos } from '../../lib/beforeAfter.ts'
import { roomLabel } from '../../lib/inspirations.ts'
import { type DraftPhoto, draftPhoto, fromCase, fromLibrary, ownPhoto } from '../../lib/portfolioDraft.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import InspirationBoard from '../InspirationBoard.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { formatDay } from '../../lib/dateText.ts'

type Source = 'case' | 'upload' | 'library'

type Props = {
  caseId: number
  casePhotos: PairablePhoto[]
  placed: DraftPhoto[]
  room: number
  onAdd: (photos: DraftPhoto[]) => void
  onClose: () => void
}

const sourceLabels: Record<Source, string> = { case: '這個案件', upload: '上傳照片', library: '靈感圖庫' }

function toggled(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
}

function CasePhotos({ photos, selected, onToggle }: { photos: PairablePhoto[]; selected: number[]; onToggle: (id: number) => void }) {
  const newest = groupPairablePhotos(photos).map((group) => ({ ...group, days: group.days.toReversed() }))
  return newest.map((group) => (
    <section key={group.source} className="stack">
      <h3 className="section-title">{group.label}</h3>
      {group.days.map(({ day, photos: ofDay }) => (
        <div key={day} className="stack">
          <span className="muted">{formatDay(day)}</span>
          <ul className="inspiration-board" aria-label={`${group.label} ${formatDay(day)}`}>
            {ofDay.map(({ id }, index) => (
              <li key={id}>
                <button type="button" className="inspiration-tile" aria-pressed={selected.includes(id)} aria-label={`${formatDay(day)} 照片 ${index + 1}`} onClick={() => onToggle(id)}>
                  <img src={thumbUrl(photoUrl(id))} alt="" loading="lazy" decoding="async" />
                  <span className="inspiration-tile__order">{selected.indexOf(id) + 1 || ''}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  ))
}

function ownWork(photos: Inspiration[], caseId: number, placed: DraftPhoto[]): Inspiration[] {
  return photos.filter(({ id, source, sourceCaseId }) => (sourceCaseId ? sourceCaseId === caseId : source === '') && !placed.some(({ inspirationId }) => inspirationId === id))
}

function LibraryPhotos({ caseId, placed, selected, onToggle }: { caseId: number; placed: DraftPhoto[]; selected: Inspiration[]; onToggle: (photo: Inspiration) => void }) {
  const library = useLoaded('portfolio-library', inspirationsApi.list)
  const photos = ownWork(library.value?.photos ?? [], caseId, placed)
  return (
    <>
      {library.phase === 'loading' && <p className="muted">載入中…</p>}
      <ErrorText message={library.error} />
      {photos.length > 0 && (
        <>
          <p className="hint">請只選自己完工的照片。</p>
          <InspirationBoard photos={photos} selected={selected.map(({ id }) => id)} marks={new Map()} onTap={onToggle} />
        </>
      )}
      {library.value && photos.length === 0 && <p className="empty">圖庫裡沒有自己完工的照片。</p>}
    </>
  )
}

function WorkPhotoPicker({ caseId, casePhotos, placed, room, onAdd, onClose }: Props) {
  const available = casePhotos.filter(({ id }) => !placed.some(({ casePhotoIds }) => casePhotoIds.includes(id)))
  const [source, setSource] = useState<Source>(available.length > 0 ? 'case' : 'upload')
  const [picked, setPicked] = useState<number[]>([])
  const [kept, setKept] = useState<Inspiration[]>([])
  const [uploaded, setUploaded] = useState<number[]>([])
  const [pending, setPending] = useState(0)
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  const sources = (['case', 'upload', 'library'] as const).filter((key) => key !== 'case' || available.length > 0)
  const count = picked.length + kept.length + uploaded.length

  function add() {
    onAdd([
      ...picked.map((id) => draftPhoto(fromCase(id))),
      ...uploaded.map((id) => draftPhoto(ownPhoto(id))),
      ...kept.map(({ id, room: key }) => draftPhoto(fromLibrary(id), { space: roomLabel(key) })),
    ])
    onClose()
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉加照片" onClick={onClose} />
      <div className="sheet inspiration-picker" role="dialog" aria-modal="true" aria-label="加照片">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">加照片</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <div className="segmented" role="group" aria-label="照片來源">
          {sources.map((key) => (
            <button key={key} type="button" className={`segmented__option${source === key ? ' segmented__option--active' : ''}`} aria-pressed={source === key} onClick={() => setSource(key)}>
              {sourceLabels[key]}
            </button>
          ))}
        </div>
        {source === 'case' && <CasePhotos photos={available} selected={picked} onToggle={(id) => setPicked((current) => toggled(current, id))} />}
        {source === 'library' && (
          <LibraryPhotos caseId={caseId} placed={placed} selected={kept} onToggle={(photo) => setKept((current) => (current.some(({ id }) => id === photo.id) ? current.filter(({ id }) => id !== photo.id) : [...current, photo]))} />
        )}
        <div hidden={source !== 'upload'}>
          <PhotoUploader upload={portfolioApi.uploadPhoto} srcFor={portfolioPhotoUrl} photoIds={uploaded} onChange={(change) => setUploaded(change)} onPendingChange={setPending} addLabel="選照片（可一次選多張）" alt="要放進作品的照片" waitingAction="加入" />
        </div>
        <div className="inspiration-picker__bar">
          <ErrorText message={count > room ? `最多再加 ${room} 張` : ''} />
          <button type="button" className="button button--primary button--block" disabled={count === 0 || count > room || pending > 0} onClick={add}>
            {pending > 0 ? `還有 ${pending} 張在上傳` : count > 0 ? `加入 ${count} 張` : '點照片來選'}
          </button>
        </div>
      </div>
    </>
  )
}

export default WorkPhotoPicker
