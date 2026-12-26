import type { SpotPhoto } from '../../api/types.ts'
import { nearestPlace, photoDay } from '../../lib/photoSpots.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { usePreloadedPhotos } from '../../lib/usePreloadedPhotos.ts'
import { useSwipe } from '../../lib/useSwipe.ts'
import TimeTape from './TimeTape.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

type Props = { name: string; photos: SpotPhoto[]; at: number; today: string; onMove: (at: number) => void; onOpen: (photoId: number) => void }

const nearby = 2

function SpotProcess({ name, photos, at, today, onMove, onOpen }: Props) {
  const place = nearestPlace(at, photos.length)
  const under = Math.floor(at)
  const over = Math.ceil(at)
  const swipe = useSwipe({ hasPrevious: place > 0, hasNext: place < photos.length - 1, onStep: (step) => onMove(place + step) })
  const layers = under === over ? [under] : [under, over]
  usePreloadedPhotos(photos.filter((_, index) => index !== place && Math.abs(index - place) <= nearby).map(({ id }) => screenUrl(photoUrl(id))))

  return (
    <>
      <button type="button" className="spot-stage" aria-label={`看大圖：${photoDay(photos[place], today)}`} onClick={() => onOpen(photos[place].id)} {...swipe.handlers}>
        {layers.map((index) => {
          const url = photoUrl(photos[index].id)
          return (
            <img
              key={photos[index].id}
              src={screenUrl(url)}
              alt={index === place ? `${name} ${photoDay(photos[index], today)}` : ''}
              draggable={false}
              style={{ opacity: index === under ? 1 : at - under, backgroundImage: `url("${thumbUrl(url)}")` }}
            />
          )
        })}
      </button>
      {photos.length > 1 && <TimeTape photos={photos} at={at} today={today} onMove={onMove} />}
    </>
  )
}

export default SpotProcess
