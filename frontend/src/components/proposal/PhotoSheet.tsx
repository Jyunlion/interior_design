import '../../styles/chip-strip.css'
import { useState } from 'react'
import type { ProposalItemInput } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { canMoveToOption, coverPlace, neighbour, photoDropped, photoMoved, type PhotoPlace, photoToNewSpace, photoToOption, samePlace, withCover, withSection } from '../../lib/proposalLayout.ts'
import { type DraftOption, maxProposalSections, sectionNames } from '../../lib/proposals.ts'
import { roomOfSpace } from '../../lib/roomOfSpace.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import type { KeptPhotos } from '../../lib/useKeptPhotos.ts'
import ErrorText from '../ErrorText.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

const maxTitle = 60
const maxSpec = 200

type Props = {
  options: DraftOption[]
  place: PhotoPlace
  kept: KeptPhotos
  onChange: (update: (options: DraftOption[]) => DraftOption[]) => void
  onPlace: (place: PhotoPlace) => void
  onRemove: () => void
  onClose: () => void
}

function PhotoSheet({ options, place, kept, onChange, onPlace, onRemove, onClose }: Props) {
  const [picking, setPicking] = useState(false)
  if (picking) {
    return <MaterialPicker onPick={({ name, spec }) => onChange((current) => withCaption(current, place, { title: name.slice(0, maxTitle), spec: spec.slice(0, maxSpec) }))} onClose={() => setPicking(false)} />
  }
  return <PhotoActions {...{ options, place, kept, onChange, onPlace, onRemove, onClose }} onPickMaterial={() => setPicking(true)} />
}

function withCaption(options: DraftOption[], { sectionKey, photoId }: PhotoPlace, caption: Partial<ProposalItemInput>): DraftOption[] {
  return withSection(options, sectionKey, (section) => ({ ...section, items: section.items.map((item) => (item.photoId === photoId ? { ...item, ...caption } : item)) }))
}

function PhotoActions({ options, place, kept, onChange, onPlace, onRemove, onClose, onPickMaterial }: Props & { onPickMaterial: () => void }) {
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  const option = options.find(({ key }) => key === place.optionKey)
  const section = option?.sections.find(({ key }) => key === place.sectionKey)
  const index = section?.items.findIndex(({ photoId }) => photoId === place.photoId) ?? -1
  if (!option || !section || index < 0) {
    return null
  }
  const item = section.items[index]
  const url = photoUrl(place.photoId)
  const isCover = samePlace(coverPlace(options), place)
  const spaceName = section.name.trim() || '這個區塊'
  const newSpaces = option.sections.length < maxProposalSections ? sectionNames.filter((name) => !option.sections.some((other) => other.name.trim() === name)) : []

  function moveTo({ options: moved, place: next }: { options: DraftOption[]; place: PhotoPlace }) {
    onChange(() => moved)
    onPlace(next)
  }

  const step = (by: -1 | 1) => (
    <button type="button" className="button button--secondary" disabled={neighbour(section, place.photoId, by) === undefined} onClick={() => onChange((current) => withSection(current, place.sectionKey, (latest) => photoMoved(latest, place.photoId, by)))}>
      {by < 0 ? '往前移' : '往後移'}
    </button>
  )

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉照片" onClick={onClose} />
      <div className="sheet sheet--short layout-sheet" role="dialog" aria-modal="true" aria-label={`${spaceName}照片 ${index + 1}`}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">
            {spaceName} {index + 1}／{section.items.length}
          </h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            完成
          </button>
        </div>
        <img className="layout-sheet__photo" src={screenUrl(url)} alt="" style={{ backgroundImage: `url("${thumbUrl(url)}")` }} />
        <div className="layout-sheet__steps">
          {step(-1)}
          {step(1)}
          <button type="button" className="button button--secondary" disabled={isCover} onClick={() => onChange((current) => withCover(current, place))}>
            {isCover ? '這張是封面' : '設成封面'}
          </button>
        </div>
        <div className="layout-sheet__move">
          <span className="muted">空間</span>
          <div className="chip-strip" role="group" aria-label="放在哪個空間">
            {option.sections.map((other) => {
              const here = other.key === section.key
              return (
                <button
                  key={other.key}
                  type="button"
                  className={`chip-link${here ? ' chip-link--active' : ''}`}
                  aria-pressed={here}
                  disabled={!here && other.items.some(({ photoId }) => photoId === place.photoId)}
                  onClick={() => !here && moveTo({ options: photoDropped(options, place, { sectionKey: other.key }), place: { ...place, sectionKey: other.key } })}
                >
                  {other.name.trim() || '未命名'}
                </button>
              )
            })}
            {newSpaces.map((name) => (
              <button key={name} type="button" className="chip-link layout-sheet__new" onClick={() => moveTo(photoToNewSpace(options, place, name))}>
                ＋ {name}
              </button>
            ))}
          </div>
        </div>
        {options.length > 1 && (
          <div className="layout-sheet__move">
            <span className="muted">方案</span>
            <div className="chip-strip" role="group" aria-label="放在哪個方案">
              {options.map((other) => {
                const here = other.key === option.key
                return (
                  <button key={other.key} type="button" className={`chip-link${here ? ' chip-link--active' : ''}`} aria-pressed={here} disabled={!here && !canMoveToOption(options, place, other)} onClick={() => !here && moveTo(photoToOption(options, place, other.key))}>
                    {other.name || '未命名方案'}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div className="layout-sheet__caption">
          <input className="ink-input" aria-label="品名（選填）" placeholder="品名，例：超耐磨木地板" maxLength={maxTitle} value={item.title} onChange={(event) => onChange((current) => withCaption(current, place, { title: event.target.value }))} />
          <input className="ink-input" aria-label="規格或說明（選填）" placeholder="規格或說明" maxLength={maxSpec} value={item.spec} onChange={(event) => onChange((current) => withCaption(current, place, { spec: event.target.value }))} />
          <button type="button" className="button button--quiet button--small" onClick={onPickMaterial}>
            從材料庫帶入
          </button>
        </div>
        <div className="layout-sheet__foot">
          {kept.idOf(place.photoId) === undefined ? (
            <button type="button" className="button button--quiet button--small" onClick={() => void kept.keep(place.photoId, roomOfSpace(section.name))}>
              存到靈感圖庫
            </button>
          ) : (
            <span className="muted">✓ 在靈感圖庫裡</span>
          )}
          <button type="button" className="button button--danger-text button--small" onClick={onRemove}>
            移除照片
          </button>
        </div>
        <ErrorText message={kept.last?.photoId === place.photoId ? kept.last.error : ''} />
      </div>
    </>
  )
}

export default PhotoSheet
