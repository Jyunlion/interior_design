import { useState } from 'react'
import { maxSpaceLength, spaceChips } from '../../lib/beforeAfter.ts'
import { coverOf, type DraftPhoto, moved, pairChoices, photoKey, refUrl, type WorkDraft, withoutPair, withPair } from '../../lib/portfolioDraft.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { type UndoableRemoval, useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import UndoNotice from '../UndoNotice.tsx'
import '../../styles/chip-strip.css'
import '../../styles/inspirations.css'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = {
  draft: WorkDraft
  onChange: (change: Partial<WorkDraft>) => void
  onAdd: () => void
}

function photoMark({ space, isBefore }: DraftPhoto, isCover: boolean): string {
  return [isCover && '封面', isBefore && '施工前', space].filter(Boolean).join(' ')
}

function photoName(photo: DraftPhoto, index: number, isCover: boolean): string {
  return [`照片 ${index + 1}`, photoMark(photo, isCover), photo.before && '有施工前'].filter(Boolean).join('，')
}

type SheetProps = Props & { removal: UndoableRemoval<DraftPhoto>; index: number; onMoved: (index: number) => void; onClose: () => void }

function PhotoSheet({ draft, index, removal, onChange, onMoved, onClose }: SheetProps) {
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  const { photos } = draft
  const photo = photos[index]
  const isCover = coverOf(draft) === photo
  const choices = pairChoices(photos, photo)
  const change = (given: Partial<DraftPhoto>) => onChange({ photos: photos.map((other) => (other === photo ? { ...other, ...given } : other)) })
  const setSpace = (space: string) => change({ space })

  function pairWith(other: DraftPhoto) {
    const after = photo.isBefore ? other : photo
    const paired = withPair(photos, photo.isBefore ? photo : other, after)
    onChange({ photos: paired })
    onMoved(paired.findIndex((each) => photoKey(each) === photoKey(after)))
  }

  function move(by: -1 | 1) {
    onChange({ photos: moved(photos, index, by) })
    onMoved(index + by)
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉照片設定" onClick={onClose} />
      <div className="sheet sheet--short work-photo-sheet" role="dialog" aria-modal="true" aria-label={photoName(photo, index, isCover)}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">第 {index + 1} 張</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            好了
          </button>
        </div>
        <div className="work-photo-sheet__photos">
          {photo.before && <img src={thumbUrl(refUrl(photo.before))} alt="施工前" />}
          <img src={thumbUrl(refUrl(photo.photo))} alt={photo.before ? '完工後' : ''} />
        </div>
        {photo.before ? (
          <button type="button" className="button button--quiet button--small work-photo-sheet__split" onClick={() => onChange({ photos: withoutPair(photos, photo) })}>
            拆開這組對照
          </button>
        ) : (
          <div className="segmented" role="group" aria-label="什麼時候拍的">
            {[false, true].map((isBefore) => (
              <button key={String(isBefore)} type="button" className={`segmented__option${photo.isBefore === isBefore ? ' segmented__option--active' : ''}`} aria-pressed={photo.isBefore === isBefore} onClick={() => change({ isBefore })}>
                {isBefore ? '施工前' : '完工照'}
              </button>
            ))}
          </div>
        )}
        {choices.length > 0 && (
          <div className="work-pairing" role="group" aria-label={photo.isBefore ? '配哪一張完工照' : '配哪一張施工前'}>
            <span>{photo.isBefore ? '配哪一張完工照' : '配哪一張施工前'}</span>
            <div className="chip-strip">
              {choices.map((other) => (
                <button key={photoKey(other)} type="button" aria-label={`和第 ${photos.indexOf(other) + 1} 張${other.space && `（${other.space}）`}做成對照`} onClick={() => pairWith(other)}>
                  <img src={thumbUrl(refUrl(other.photo))} alt="" />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="chip-strip" role="group" aria-label="空間">
          {spaceChips.map((space) => (
            <button key={space} type="button" className={`chip-link${photo.space === space ? ' chip-link--active' : ''}`} aria-pressed={photo.space === space} onClick={() => setSpace(photo.space === space ? '' : space)}>
              {space}
            </button>
          ))}
        </div>
        <label className="field">
          <span>空間名稱</span>
          <input className="input" value={photo.space} maxLength={maxSpaceLength} placeholder="例：餐廚區" onChange={(event) => setSpace(event.target.value)} />
        </label>
        <div className="work-photo-sheet__actions">
          <button type="button" className="button button--secondary" disabled={isCover || photo.isBefore} onClick={() => onChange({ cover: photoKey(photo) })}>
            {isCover ? '這張是封面' : '設成封面'}
          </button>
          <button type="button" className="button button--secondary" disabled={index === 0} onClick={() => move(-1)}>
            往前
          </button>
          <button type="button" className="button button--secondary" disabled={index === photos.length - 1} onClick={() => move(1)}>
            往後
          </button>
        </div>
        <button
          type="button"
          className="button button--danger-text"
          onClick={() => {
            removal.remove(photo, `第 ${index + 1} 張照片`)
            onClose()
          }}
        >
          不放這張
        </button>
      </div>
    </>
  )
}

function WorkPhotos(props: Props) {
  const { draft, onAdd, onChange } = props
  const removal = useUndoableRemoval(draft.photos, (photos) => onChange({ photos }))
  const [opened, setOpened] = useState<number | null>(null)
  const cover = coverOf(draft)
  return (
    <>
      <ul className="inspiration-board work-photos" aria-label="作品照片">
        {draft.photos.map((photo, index) => (
          <li key={photoKey(photo)} className={photo === cover ? 'inspiration-board__large' : undefined}>
            <button type="button" className="inspiration-tile" aria-label={photoName(photo, index, photo === cover)} onClick={() => setOpened(index)}>
              <img src={thumbUrl(refUrl(photo.photo))} alt="" decoding="async" />
              {photo.before && <img className="work-photos__before" src={thumbUrl(refUrl(photo.before))} alt="" decoding="async" />}
              {(photo === cover || photo.space || photo.isBefore) && <span className={`work-photos__mark${photo.isBefore ? ' work-photos__mark--earlier' : ''}`}>{photoMark(photo, photo === cover)}</span>}
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="inspiration-tile work-photos__add" onClick={onAdd}>
            ＋ 加照片
          </button>
        </li>
      </ul>
      <UndoNotice removal={removal} />
      {opened !== null && draft.photos[opened] && <PhotoSheet {...props} removal={removal} index={opened} onMoved={setOpened} onClose={() => setOpened(null)} />}
    </>
  )
}

export default WorkPhotos
