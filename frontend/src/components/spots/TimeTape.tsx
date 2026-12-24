import { type CSSProperties, type KeyboardEvent, useId } from 'react'
import type { SpotPhoto } from '../../api/types.ts'
import { nearestPlace, photoDay } from '../../lib/photoSpots.ts'

type Props = { photos: SpotPhoto[]; at: number; today: string; onMove: (at: number) => void }

const steps: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, PageDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 1, Home: -Infinity, End: Infinity }

function TimeTape({ photos, at, today, onMove }: Props) {
  const id = useId()
  const last = photos.length - 1
  const place = nearestPlace(at, photos.length)
  const settle = () => onMove(place)

  function stepByKey(event: KeyboardEvent) {
    const by = steps[event.key]
    if (by !== undefined) {
      event.preventDefault()
      onMove(nearestPlace(place + by, photos.length))
    }
  }

  return (
    <div className="time-tape" style={{ '--at': at / last } as CSSProperties}>
      <div className="time-tape__blade" aria-hidden="true">
        {photos.map((photo, index) => (
          <i key={photo.id} style={{ '--tick': index / last } as CSSProperties} />
        ))}
        <b />
      </div>
      <div className="time-tape__ends" aria-hidden="true">
        <span>{photoDay(photos[0], today)}</span>
        <span>{photoDay(photos[last], today)}</span>
      </div>
      <label className="visually-hidden" htmlFor={id}>
        拖曳看每一次拍的
      </label>
      <input
        id={id}
        type="range"
        min="0"
        max={last}
        step="any"
        value={at}
        aria-valuetext={`${photoDay(photos[place], today)}，第 ${place + 1} 張，共 ${photos.length} 張`}
        onChange={(event) => onMove(Number(event.target.value))}
        onKeyDown={stepByKey}
        onPointerUp={settle}
        onPointerCancel={settle}
        onBlur={settle}
      />
    </div>
  )
}

export default TimeTape
