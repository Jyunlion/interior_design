import { type KeyboardEvent, useRef, useState } from 'react'
import type { ProposalReaction } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import type { SpreadPhoto } from '../../lib/proposalSpread.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { useZoomedIn } from '../../lib/useZoomedIn.ts'
import MarkedStagePhoto from './MarkedStagePhoto.tsx'
import Marks from './Marks.tsx'
import PresentPhoto from './PresentPhoto.tsx'
import SwipeTrack from './SwipeTrack.tsx'
import '../../styles/photo-slides.css'

export type ViewerAction = { label: string; run: (photoId: number) => void; offered?: (photoId: number) => boolean }

type Props = {
  photos: SpreadPhoto[]
  start: number
  photoSrc: (id: number) => string
  marks?: Record<string, ProposalReaction>
  onMark?: (itemId: number, reaction: ProposalReaction) => void
  actions?: ViewerAction[]
  onClose: () => void
}

function keepFocusInside(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') {
    return
  }
  const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('button')].filter((button) => !button.closest('[inert]'))
  const edge = event.shiftKey ? buttons[0] : buttons.at(-1)
  if (document.activeElement === edge) {
    event.preventDefault()
    const next = event.shiftKey ? buttons.at(-1) : buttons[0]
    next?.focus()
  }
}

function PhotoViewer({ photos, start, photoSrc, marks = {}, onMark, actions = [], onClose }: Props) {
  const [at, setAt] = useState(start)
  const zoomedIn = useZoomedIn()
  const closing = useRef(false)
  const offered = actions.filter((action) => action.offered?.(photos[at].item.photoId) ?? true)
  const step = (by: -1 | 1) => setAt((current) => Math.min(Math.max(current + by, 0), photos.length - 1))

  function close() {
    if (!closing.current) {
      closing.current = true
      onClose()
    }
  }

  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: close, ArrowLeft: () => step(-1), ArrowRight: () => step(1) })

  return (
    <div className="present photo-viewer no-print" role="dialog" aria-modal="true" aria-label="看大圖" onKeyDown={keepFocusInside}>
      <div className="present__bar">
        <button ref={closeButton} type="button" className="present__exit" aria-label="關閉大圖" onClick={close}>
          ×
        </button>
        <p className="present__title">
          <span>{photos[at].place}</span>
        </p>
        <p className="present__place" role="status">
          {at + 1}／{photos.length}
        </p>
      </div>
      <SwipeTrack at={at} count={photos.length} unit="張" kindOf={() => 'space'} labelOf={(place) => photos[place].label} onStep={step}>
        {(place, edges) => {
          const { item, label, title, spec, mark } = photos[place]
          const url = photoSrc(item.photoId)
          const src = zoomedIn && place === at ? url : screenUrl(url)
          return (
            <>
              <div className="present__stage">
                {mark ? <MarkedStagePhoto photoId={item.photoId} url={url} src={src} label={label} mark={mark} /> : <PresentPhoto photoId={item.photoId} url={url} src={src} label={label} />}
                {edges}
              </div>
              {(title || spec || onMark || item.reaction) && (
                <div className="present__panel">
                  {(title || spec) && (
                    <p className="present__caption">
                      {title && <strong>{title}</strong>}
                      {spec && <span>{spec}</span>}
                    </p>
                  )}
                  <Marks label={`大圖的${label}`} reaction={(onMark ? marks[item.id] : item.reaction) ?? ''} onMark={onMark && ((reaction) => onMark(item.id, reaction))} />
                </div>
              )}
            </>
          )
        }}
      </SwipeTrack>
      {offered.length > 0 && (
        <div className="present__action">
          {offered.map(({ label, run }) => (
            <button key={label} type="button" className="button button--secondary" onClick={() => run(photos[at].item.photoId)}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default PhotoViewer
