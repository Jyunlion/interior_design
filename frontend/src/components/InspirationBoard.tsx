import type { Ref } from 'react'
import { inspirationPhotoUrl } from '../api/inspirations.ts'
import type { Inspiration } from '../api/types.ts'
import type { PhotoMark } from '../lib/inspirationPicks.ts'
import { tagText } from '../lib/inspirations.ts'
import '../styles/inspirations.css'
import { thumbUrl } from '../api/fileUrls.ts'

const largeFavourites = 4

const markLabels: Record<PhotoMark, string> = { liked: '業主喜歡', disliked: '業主不要', placed: '已在這區' }

type BoardPhoto = Pick<Inspiration, 'id' | 'room' | 'styles'> & { favourite?: boolean }

type Props<T extends BoardPhoto> = {
  photos: T[]
  label?: string
  selected?: number[]
  marks?: Map<number, PhotoMark>
  current?: number
  ref?: Ref<HTMLUListElement>
  onTap: (photo: T) => void
}

function InspirationBoard<T extends BoardPhoto>({ photos, label = '靈感照片', selected, marks, current, ref, onTap }: Props<T>) {
  return (
    <ul ref={ref} className="inspiration-board" aria-label={label}>
      {photos.map((photo, index) => {
        const mark = marks?.get(photo.id)
        const order = selected ? selected.indexOf(photo.id) + 1 : 0
        const large = !marks && photo.favourite && index < largeFavourites
        const name = [`照片 ${index + 1}`, tagText(photo) || '沒標籤', mark && markLabels[mark]].filter(Boolean).join('，')
        return (
          <li key={photo.id} className={large ? 'inspiration-board__large' : undefined}>
            <button type="button" className="inspiration-tile" data-tile={photo.id} aria-current={photo.id === current || undefined} disabled={mark === 'placed'} aria-pressed={selected && order > 0} aria-label={name} onClick={() => onTap(photo)}>
              <img src={thumbUrl(inspirationPhotoUrl(photo.id))} alt="" loading="lazy" decoding="async" />
              {mark && <span className={`inspiration-tile__mark inspiration-tile__mark--${mark}`}>{markLabels[mark]}</span>}
              {!marks && photo.favourite && (
                <span className="inspiration-tile__star" aria-hidden="true">
                  ★
                </span>
              )}
              {selected && mark !== 'placed' && <span className="inspiration-tile__order">{order || ''}</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default InspirationBoard
