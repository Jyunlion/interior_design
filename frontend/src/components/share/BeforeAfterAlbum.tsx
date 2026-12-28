import { useEffect, useState } from 'react'
import type { ShareBeforeAfterPair } from '../../api/types.ts'
import ShareFold from './ShareFold.tsx'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

type View = 'before' | 'both' | 'after'
type Shot = { url: string; label: string }

const viewLabels: Record<View, string> = {
  before: '施工前',
  both: '並排',
  after: '完工後',
}
const views: View[] = ['before', 'both', 'after']

function PairLightbox({ space, shots, start, onClose }: { space: string; shots: Shot[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start)

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  const shot = shots[index]
  const other = 1 - index
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${space}${shot.label}`}>
      <button type="button" className="lightbox__backdrop" aria-label="關閉照片" onClick={onClose} />
      <img className="lightbox__image" src={shot.url} alt={`${space}${shot.label}`} />
      <div className="lightbox__bar">
        <span />
        <span className="lightbox__count">
          {space}・{shot.label}
        </span>
        <button type="button" className="button button--secondary button--small" onClick={() => setIndex(other)}>
          看{shots[other].label}
        </button>
      </div>
      <button type="button" className="button button--primary lightbox__close" onClick={onClose}>
        關閉
      </button>
    </div>
  )
}

function PairCard({ token, pair }: { token: string; pair: ShareBeforeAfterPair }) {
  const [view, setView] = useState<View>('both')
  const [enlarged, setEnlarged] = useState<number | null>(null)
  const shots: Shot[] = [
    { url: sharePhotoUrl(token, pair.beforePhotoId), label: '施工前' },
    { url: sharePhotoUrl(token, pair.afterPhotoId), label: '完工後' },
  ]
  const shown = view === 'both' ? [0, 1] : view === 'before' ? [0] : [1]
  return (
    <li className="group__item before-after-card stack">
      <span className="group__title">{pair.space}</span>
      <div className={`before-after-card__photos${view === 'both' ? '' : ' before-after-card__photos--single'}`}>
        {shown.map((index) => (
          <button
            key={index}
            type="button"
            className="before-after-card__photo"
            onClick={() => setEnlarged(index)}
            aria-label={`放大${pair.space}${shots[index].label}`}
          >
            <img src={view === 'both' ? thumbUrl(shots[index].url) : shots[index].url} alt={`${pair.space}${shots[index].label}`} loading="lazy" />
            <span className="before-after-card__tag">{shots[index].label}</span>
          </button>
        ))}
      </div>
      <div className="segmented" role="group" aria-label={`${pair.space}顯示方式`}>
        {views.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={view === option}
            className={`segmented__option${view === option ? ' segmented__option--active' : ''}`}
            onClick={() => setView(option)}
          >
            {viewLabels[option]}
          </button>
        ))}
      </div>
      {enlarged !== null && <PairLightbox space={pair.space} shots={shots} start={enlarged} onClose={() => setEnlarged(null)} />}
    </li>
  )
}

function BeforeAfterAlbum({ token, pairs }: { token: string; pairs: ShareBeforeAfterPair[] }) {
  if (pairs.length === 0) {
    return null
  }
  return (
    <ShareFold id="before-after-album-heading" title="完工前後對照" meta={`${pairs.length} 處`}>
      <ul className="group">
        {pairs.map((pair) => (
          <PairCard key={pair.id} token={token} pair={pair} />
        ))}
      </ul>
    </ShareFold>
  )
}

export default BeforeAfterAlbum
