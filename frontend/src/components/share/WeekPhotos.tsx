import type { ReactNode } from 'react'
import type { WeeklyReportPhoto } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { storyPhotoLabel } from '../../lib/weekStory.ts'
import '../../styles/week-story.css'
import { thumbUrl } from '../../api/fileUrls.ts'
import { formatDay } from '../../lib/dateText.ts'

type OneProps = { photo: WeeklyReportPhoto; photoSrc: (id: number) => string; onOpen: (photoId: number) => void }

function OnePhoto({ id, name, label, eager, photoSrc, onOpen }: { id: number; name: string; label: ReactNode; eager: boolean } & Omit<OneProps, 'photo'>) {
  const url = photoSrc(id)
  return (
    <button type="button" className="week-photo" aria-label={`看大圖：${name}`} onClick={() => onOpen(id)}>
      <img src={screenUrl(url)} alt="" loading={eager ? undefined : 'lazy'} style={{ backgroundImage: `url("${thumbUrl(url)}")` }} />
      <span>{label}</span>
    </button>
  )
}

function StoryPhoto({ photo, eager, ...rest }: OneProps & { eager: boolean }) {
  const { photoId, takenOn, beforePhotoId, beforeTakenOn = '', caption } = photo
  const label = (
    <>
      {caption && <strong>{caption}</strong>} {formatDay(takenOn)}
    </>
  )
  if (!beforePhotoId) {
    return <OnePhoto id={photoId} name={storyPhotoLabel(photo)} label={label} eager={eager} {...rest} />
  }
  return (
    <div className="week-pair">
      <OnePhoto id={beforePhotoId} name={storyPhotoLabel({ ...photo, takenOn: beforeTakenOn })} label={formatDay(beforeTakenOn)} eager={eager} {...rest} />
      <OnePhoto id={photoId} name={storyPhotoLabel(photo)} label={label} eager={eager} {...rest} />
    </div>
  )
}

type Props = {
  label: string
  photos: WeeklyReportPhoto[]
  photoSrc: (id: number) => string
  onOpen: (photoId: number) => void
  under?: (photo: WeeklyReportPhoto, index: number) => ReactNode
  last?: ReactNode
}

function WeekPhotos({ label, photos, photoSrc, onOpen, under, last }: Props) {
  if (photos.length === 0 && !last) {
    return null
  }
  return (
    <ul className="week-slides" aria-label={label}>
      {photos.map((photo, index) => (
        <li key={photo.photoId} className={under ? 'week-slide reveal-row' : 'week-slide'}>
          <div className="week-slide__frame">
            <StoryPhoto photo={photo} eager={index === 0} photoSrc={photoSrc} onOpen={onOpen} />
            {photos.length > 1 && (
              <span className="week-slide__at" aria-hidden="true">
                {index + 1}／{photos.length}
              </span>
            )}
          </div>
          {under?.(photo, index)}
        </li>
      ))}
      {last && <li className="week-slide">{last}</li>}
    </ul>
  )
}

export default WeekPhotos
