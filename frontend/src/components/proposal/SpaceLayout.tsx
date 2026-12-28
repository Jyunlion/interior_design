import { type DragEvent, useRef, useState } from 'react'
import { materialsApi } from '../../api/materials.ts'
import type { ProposalItemInput } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { type DropSpot, type LaidPhoto, laidOut, type PhotoPlace } from '../../lib/proposalLayout.ts'
import type { DraftSection } from '../../lib/proposals.ts'
import { largeImage } from '../../lib/proposalSpread.ts'
import type { OfferedUndo } from '../../lib/useUndoableRemoval.ts'
import InspirationPicker from '../InspirationPicker.tsx'
import ItemActionsMenu from '../ItemActionsMenu.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import PaintBand from '../PaintBand.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import ProposalColors from '../ProposalColors.tsx'
import UndoNotice from '../UndoNotice.tsx'
import GrowingText from './GrowingText.tsx'
import { tileId } from './tileId.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

type Props = {
  caseId: number
  section: DraftSection
  optionPhotos: number[]
  coverId?: number
  first: boolean
  last: boolean
  wide: boolean
  dragged: PhotoPlace | null
  removal: OfferedUndo
  onChange: (update: (section: DraftSection) => DraftSection) => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
  onOpen: (photoId: number) => void
  onDrag: (photoId: number | null) => void
  onDropPhoto: (spot: DropSpot) => void
  onLibraryUsed: () => void
  onPendingChange: (pending: number) => void
}

type Over = { photoId?: number; after: boolean }

type DroppedFiles = { key: number; files: File[] }

function hasFiles({ dataTransfer }: DragEvent): boolean {
  return dataTransfer.types.includes('Files')
}

type TileProps = {
  photo: LaidPhoto
  label: string
  isCover: boolean
  wide: boolean
  mark: 'before' | 'after' | 'lifted' | ''
  id: string
  onOpen: () => void
  onDrag: (dragging: boolean) => void
}

function Tile({ photo: { item, index, shape, title, spec }, label, isCover, wide, mark, id, onOpen, onDrag }: TileProps) {
  const url = photoUrl(item.photoId)
  const large = largeImage.includes(shape)
  const marked = item.reaction && { like: '當面喜歡', dislike: '當面不要' }[item.reaction]
  return (
    <li
      className={`shot shot--${shape}${mark ? ` layout-tile--${mark}` : ''}`}
      data-photo={item.photoId}
      draggable={wide}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', '')
        onDrag(true)
      }}
      onDragEnd={() => onDrag(false)}
    >
      <div className="shot__frame">
        <button type="button" id={id} className="shot__photo layout-tile" aria-label={`${label}照片 ${index + 1}：${item.title || '加說明'}`} onClick={onOpen}>
          <img src={large ? screenUrl(url) : thumbUrl(url)} style={large ? { backgroundImage: `url("${thumbUrl(url)}")` } : undefined} alt="" loading="lazy" draggable={false} />
        </button>
        {isCover && <span className="layout-tile__cover">封面</span>}
        {marked && (
          <span className={`layout-tile__mark layout-tile__mark--${item.reaction}`}>
            {marked}
          </span>
        )}
      </div>
      {(title || spec) && (
        <div className="shot__foot">
          <p className="shot__caption">
            {title && <strong>{title}</strong>}
            {spec && <span className="muted">{spec}</span>}
          </p>
        </div>
      )}
    </li>
  )
}

function SpaceLayout({ caseId, section, optionPhotos, coverId, first, last, wide, dragged, removal, onChange, onMove, onRemove, onOpen, onDrag, onDropPhoto, onLibraryUsed, onPendingChange }: Props) {
  const [picking, setPicking] = useState<'inspiration' | 'material' | null>(null)
  const [coloring, setColoring] = useState(false)
  const [over, setOver] = useState<Over | null>(null)
  const [dropped, setDropped] = useState<DroppedFiles[]>([])
  const nextDrop = useRef(1)
  const waiting = useRef(new Map<number, number>())
  const label = section.name.trim() || '這個區塊'
  const photos = laidOut(section)
  const scenes = photos.filter(({ shape }) => shape !== 'sample')
  const samples = photos.filter(({ shape }) => shape === 'sample')

  function addItems(added: ProposalItemInput[]) {
    onChange((current) => ({ ...current, items: [...current.items, ...added.filter(({ photoId }) => !current.items.some((item) => item.photoId === photoId))] }))
  }

  function addUploaded(photoId: number, placeIn: (photoIds: number[]) => number) {
    onChange((current) => ({ ...current, items: current.items.toSpliced(placeIn(current.items.map((item) => item.photoId)), 0, { photoId, title: '', spec: '' }) }))
  }

  function countPending(uploader: number, count: number) {
    waiting.current.set(uploader, count)
    onPendingChange([...waiting.current.values()].reduce((sum, one) => sum + one, 0))
  }

  function overAt(event: DragEvent): Over {
    const tile = (event.target as HTMLElement).closest<HTMLElement>('[data-photo]')
    if (!tile || dragged === null) {
      return { after: false }
    }
    const box = tile.getBoundingClientRect()
    const alongside = tile.classList.contains('shot--sample') ? event.clientY > box.top + box.height / 2 : event.clientX > box.left + box.width / 2
    return { photoId: Number(tile.dataset.photo), after: alongside }
  }

  function dragOver(event: DragEvent) {
    if (dragged === null && !hasFiles(event)) {
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = dragged === null ? 'copy' : 'move'
    const next = overAt(event)
    if (over?.photoId !== next.photoId || over?.after !== next.after) {
      setOver(next)
    }
  }

  function drop(event: DragEvent) {
    setOver(null)
    if (dragged !== null) {
      event.preventDefault()
      const { photoId, after } = overAt(event)
      onDropPhoto({ sectionKey: section.key, beside: photoId, after })
      return
    }
    const files = [...event.dataTransfer.files].filter(({ type }) => type.startsWith('image/'))
    if (hasFiles(event)) {
      event.preventDefault()
    }
    if (files.length > 0) {
      setDropped((current) => [...current, { key: nextDrop.current++, files }])
    }
  }

  function markOf(photoId: number): TileProps['mark'] {
    if (photoId === dragged?.photoId && section.key === dragged.sectionKey) {
      return 'lifted'
    }
    return over?.photoId === photoId ? (over.after ? 'after' : 'before') : ''
  }

  const tile = (photo: LaidPhoto) => (
    <Tile
      key={photo.item.photoId}
      id={tileId(section.key, photo.item.photoId)}
      photo={photo}
      label={label}
      isCover={photo.item.photoId === coverId}
      wide={wide}
      mark={markOf(photo.item.photoId)}
      onOpen={() => onOpen(photo.item.photoId)}
      onDrag={(dragging) => onDrag(dragging ? photo.item.photoId : null)}
    />
  )

  return (
    <section
      className={`layout-space${over && over.photoId === undefined ? ' layout-space--over' : ''}`}
      aria-label={label}
      {...(wide && {
        onDragOver: dragOver,
        onDrop: drop,
        onDragLeave: (event: DragEvent<HTMLElement>) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setOver(null)
          }
        },
      })}
    >
      <div className="layout-space__head">
        <input className="ink-input layout-space__name" aria-label="空間或主題" placeholder="空間或主題，例：客廳" maxLength={60} value={section.name} onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} />
        <button type="button" className="button button--quiet button--small" aria-expanded={coloring} aria-label={`${label}配色`} onClick={() => setColoring(!coloring)}>
          配色
        </button>
        <ItemActionsMenu
          bare
          label={`${label}的更多動作`}
          actions={[
            { label: '往上移', onSelect: () => onMove(-1), disabled: first },
            { label: '往下移', onSelect: () => onMove(1), disabled: last },
            { label: '刪除這個區塊', onSelect: onRemove, danger: true },
          ]}
        />
      </div>
      <GrowingText label={`${label}的說明`} placeholder="說明（選填）" maxLength={1000} value={section.description} onChange={(description) => onChange((current) => ({ ...current, description }))} />
      <div className="layout-space__colors" hidden={!coloring}>
        <ProposalColors sectionName={label} photos={[...new Set([...section.items.map(({ photoId }) => photoId), ...optionPhotos])]} colors={section.colors} onChange={(colors) => onChange((current) => ({ ...current, colors }))} />
      </div>
      {!coloring && section.colors.length > 0 && <PaintBand colors={section.colors} label={`${label}配色`} />}
      {scenes.length > 0 && <ul className="spread__photos">{scenes.map(tile)}</ul>}
      {samples.length > 0 && <ul className="spread__samples">{samples.map(tile)}</ul>}
      <UndoNotice removal={removal} />
      <div className="layout-add">
        <PhotoUploader caseId={caseId} onUploaded={addUploaded} onPendingChange={(count) => countPending(0, count)} addLabel="＋ 照片" inputLabel={`＋ 照片：加到${label}`} waitingAction="傳給業主" />
        {dropped.map(({ key, files }) => (
          <PhotoUploader
            key={key}
            full
            caseId={caseId}
            initialFiles={files}
            onUploaded={addUploaded}
            onPendingChange={(count) => {
              countPending(key, count)
              if (count === 0) {
                setDropped((current) => current.filter((other) => other.key !== key))
              }
            }}
            waitingAction="傳給業主"
          />
        ))}
        <button type="button" className="button button--secondary" aria-label="從靈感圖庫挑" onClick={() => setPicking('inspiration')}>
          靈感圖庫
        </button>
        <button type="button" className="button button--secondary" aria-label="從材料庫加入" onClick={() => setPicking('material')}>
          材料庫
        </button>
      </div>
      {picking === 'inspiration' && (
        <InspirationPicker
          caseId={caseId}
          space={section.name}
          placed={section.items.map(({ photoId }) => photoId)}
          onAdd={(items) => {
            addItems(items)
            onLibraryUsed()
          }}
          onClose={() => setPicking(null)}
        />
      )}
      {picking === 'material' && <MaterialPicker onPick={async ({ id }) => addItems([await materialsApi.toProposalItem(caseId, id)])} onClose={() => setPicking(null)} />}
    </section>
  )
}

export default SpaceLayout
