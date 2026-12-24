import { useState } from 'react'
import type { FirstMeetingPhoto, Inspiration } from '../../api/types.ts'
import type { PhotoMark } from '../../lib/inspirationPicks.ts'
import { everyInspiration, filterInspirations } from '../../lib/inspirations.ts'
import { balancedPhotos, fewestStylePhotos, mostStylePhotos, spreadText, toStylePhoto, type StylePhoto } from '../../lib/stylePhotos.ts'
import ActionBar from '../ActionBar.tsx'
import InspirationBoard from '../InspirationBoard.tsx'
import InspirationFilters from '../InspirationFilters.tsx'

type Props = {
  library: Inspiration[]
  seen: FirstMeetingPhoto[]
  onStart: (photos: StylePhoto[]) => void
}

function PhotoChooser({ library, seen, onStart }: Props) {
  const [offered] = useState(() => balancedPhotos(library, seen.map(({ inspirationId }) => inspirationId)))
  const [chosen, setChosen] = useState(() => offered.map(({ id }) => id))
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState(everyInspiration)
  const [full, setFull] = useState(false)
  const others = library.filter((photo) => !offered.includes(photo))
  const found = filterInspirations(others, filter)
  const photos = chosen.flatMap((id) => library.find((photo) => photo.id === id) ?? [])
  const marks = new Map<number, PhotoMark>(seen.map(({ inspirationId, reaction }) => [inspirationId, reaction === 'like' ? 'liked' : 'disliked']))
  const missing = fewestStylePhotos - chosen.length

  function toggle({ id }: Inspiration) {
    const removing = chosen.includes(id)
    setFull(!removing && chosen.length >= mostStylePhotos)
    if (removing) {
      setChosen(chosen.filter((other) => other !== id))
    } else if (chosen.length < mostStylePhotos) {
      setChosen([...chosen, id])
    }
  }

  return (
    <>
      {offered.length > 0 && (
        <section className="style-choose style-choose--offered" aria-labelledby="style-choose-title">
          <h2 id="style-choose-title">
            這次看 {chosen.length} 張<span className="muted">{spreadText(photos)}</span>
          </h2>
          <InspirationBoard photos={offered} label="這次要看的照片" selected={chosen} marks={marks} onTap={toggle} />
        </section>
      )}
      {others.length > 0 && !adding && (
        <button type="button" className="button button--secondary button--block" onClick={() => setAdding(true)}>
          從圖庫多選幾張
        </button>
      )}
      {adding && (
        <section className="style-choose" aria-label="圖庫的其他照片">
          <InspirationFilters photos={others} filter={filter} onChange={setFilter} />
          {found.length === 0 ? <p className="empty">沒有符合的照片。</p> : <InspirationBoard photos={found} label="圖庫的其他照片" selected={chosen} marks={marks} onTap={toggle} />}
        </section>
      )}
      <ActionBar status={full ? `一次最多 ${mostStylePhotos} 張` : undefined} statusTone="due">
        <button type="button" className="button button--primary" disabled={missing > 0} onClick={() => onStart(photos.map(toStylePhoto))}>
          {missing > 0 ? `再選 ${missing} 張就能開始` : `開始看 ${chosen.length} 張`}
        </button>
      </ActionBar>
    </>
  )
}

export default PhotoChooser
