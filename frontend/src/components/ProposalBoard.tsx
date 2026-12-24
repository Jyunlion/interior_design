import type { ReactNode } from 'react'
import { thumbUrl } from '../api/client.ts'
import type { ProposalOption, ProposalReaction, ProposalSection } from '../api/types.ts'
import { screenUrl } from '../lib/photoSizes.ts'
import { isGenericTitle, sharedCaption } from '../lib/proposalCaptions.ts'
import { proposalOptionAnchor } from '../lib/proposals.ts'
import { photosInOrder, type SpreadPhoto, spreadOf } from '../lib/proposalSpread.ts'
import { usePhotoViewing } from '../lib/usePhotoViewing.ts'
import PaintBand from './PaintBand.tsx'
import PhotoMarks, { MarkedAs } from './PhotoMarks.tsx'
import PhotoViewer from './present/PhotoViewer.tsx'
import '../styles/proposal-board.css'

type Photos = {
  photoSrc: (id: number) => string
  marks?: Record<string, ProposalReaction>
  onMark?: (itemId: number, reaction: ProposalReaction) => void
  photoAction?: (photoId: number, label: string, space: string) => ReactNode
}

type Props = Photos & {
  options: ProposalOption[]
  coverId?: number
  chosenLabel?: string
}

type Shape = 'lead' | 'wide' | 'half' | 'tall' | 'small' | 'sample'

const fullWidth: Shape[] = ['lead', 'wide']
const largeImage: Shape[] = [...fullWidth, 'tall']

function shapeInRow(row: SpreadPhoto[], index: number): Shape {
  if (row.length === 3) {
    return index === 0 ? 'tall' : 'small'
  }
  return row.length === 2 ? 'half' : 'wide'
}

function Shot({ photo, shape, space, onOpen, photoSrc, marks = {}, onMark, photoAction }: Photos & { photo: SpreadPhoto; shape: Shape; space: string; onOpen: (itemId: number) => void }) {
  const { item, label, title, spec } = photo
  const url = photoSrc(item.photoId)
  const large = largeImage.includes(shape)
  const picked = onMark ? marks[item.id] : item.reaction
  return (
    <li className={`shot shot--${shape}${picked === 'dislike' ? ' shot--disliked' : ''}`}>
      <div className="shot__frame keep-photo-spot">
        <button type="button" className="shot__photo" aria-label={`看大圖：${label}`} onClick={() => onOpen(item.id)}>
          <img src={large ? screenUrl(url) : thumbUrl(url)} style={large ? { backgroundImage: `url("${thumbUrl(url)}")` } : undefined} alt={label} loading="lazy" />
        </button>
        {photoAction?.(item.photoId, label, space)}
      </div>
      {(title || spec || onMark || item.reaction) && (
        <div className="shot__foot">
          {(title || spec) && (
            <p className="shot__caption">
              {title && <strong>{title}</strong>}
              {spec && <span className="muted">{spec}</span>}
            </p>
          )}
          {onMark ? <PhotoMarks label={label} picked={marks[item.id]} worded={fullWidth.includes(shape)} onMark={(reaction) => onMark(item.id, reaction)} /> : <MarkedAs item={item} />}
        </div>
      )}
    </li>
  )
}

function SpaceSpread({ section, option, coverId, onOpen, ...photos }: Photos & { section: ProposalSection; option: ProposalOption; coverId?: number; onOpen: (itemId: number) => void }) {
  const { lead, rows, samples } = spreadOf(section, option, coverId)
  const shared = section.items.length > 0 && !isGenericTitle(section.items[0].title) ? sharedCaption(section) : ''
  const shot = (photo: SpreadPhoto, shape: Shape) => <Shot key={photo.item.id} photo={photo} shape={shape} space={section.name} onOpen={onOpen} {...photos} />
  return (
    <div className="spread">
      {(section.name || shared || section.description) && (
        <div className="spread__text">
          {section.name && <h3>{section.name}</h3>}
          {shared && <p className="muted">{shared}</p>}
          {section.description && <p className="pre-wrap">{section.description}</p>}
        </div>
      )}
      {section.colors.length > 0 && <PaintBand colors={section.colors} label={`${section.name}配色`} />}
      {lead && (
        <ul className="spread__photos">
          {shot(lead, 'lead')}
          {rows.flatMap((row) => row.map((photo, index) => shot(photo, shapeInRow(row, index))))}
        </ul>
      )}
      {samples.length > 0 && <ul className="spread__samples">{samples.map((photo) => shot(photo, 'sample'))}</ul>}
    </div>
  )
}

function ProposalBoard({ options, coverId, chosenLabel = '業主選這個', ...photos }: Props) {
  const viewing = usePhotoViewing()
  const inOrder = photosInOrder(options, coverId)
  const start = inOrder.findIndex(({ item }) => item.id === viewing.viewed)
  return (
    <>
      {options.map((option) => (
        <section key={option.id} id={proposalOptionAnchor(option)} className="proposal-option" aria-label={option.name || undefined}>
          {option.name && (
            <div className="spread__text">
              <div className="proposal-option__name">
                <h2>{option.name}</h2>
                {option.chosen && <span className="badge badge--confirmed">{chosenLabel}</span>}
              </div>
              {option.description && <p className="pre-wrap">{option.description}</p>}
            </div>
          )}
          {option.sections.map((section) => (
            <SpaceSpread key={section.id} section={section} option={option} coverId={coverId} onOpen={viewing.open} {...photos} />
          ))}
        </section>
      ))}
      {start >= 0 && <PhotoViewer photos={inOrder} start={start} photoSrc={photos.photoSrc} marks={photos.marks} onMark={photos.onMark} onClose={viewing.close} />}
    </>
  )
}

export default ProposalBoard
