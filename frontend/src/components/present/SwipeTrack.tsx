import type { ReactNode } from 'react'
import { useSwipe } from '../../lib/useSwipe.ts'

type Props = {
  at: number
  count: number
  unit: string
  hidesNext?: boolean
  kindOf: (place: number) => string
  labelOf: (place: number) => string
  onStep: (step: -1 | 1) => void
  children: (place: number, edges: ReactNode) => ReactNode
}

function SwipeTrack({ at, count, unit, hidesNext, kindOf, labelOf, onStep, children }: Props) {
  const hasPrevious = at > 0
  const hasNext = at < count - 1
  const swipe = useSwipe({ hasPrevious, hasNext, onStep })
  const edges = (
    <>
      {hasPrevious && (
        <button type="button" className="present__edge present__edge--previous" aria-label={`上一${unit}`} onClick={() => onStep(-1)}>
          <span aria-hidden="true">‹</span>
        </button>
      )}
      {hasNext && !hidesNext && (
        <button type="button" className="present__edge present__edge--next" aria-label={`下一${unit}`} onClick={() => onStep(1)}>
          <span aria-hidden="true">›</span>
        </button>
      )}
    </>
  )
  return (
    <div className={`present__track${swipe.offset === null ? '' : ' present__track--dragging'}`} {...swipe.handlers}>
      {[at - 1, at, at + 1]
        .filter((place) => place >= 0 && place < count)
        .map((place) => (
          <section
            key={place}
            className={`present__slide present__slide--${kindOf(place)}`}
            aria-label={labelOf(place)}
            inert={place !== at}
            style={{ transform: `translateX(calc(${(place - at) * 100}% + ${swipe.offset ?? 0}px))` }}
          >
            {children(place, place === at && edges)}
          </section>
        ))}
    </div>
  )
}

export default SwipeTrack
