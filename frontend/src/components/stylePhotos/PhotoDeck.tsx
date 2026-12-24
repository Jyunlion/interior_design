import { useEffect, useState } from 'react'
import { inspirationPhotoUrl } from '../../api/inspirations.ts'
import type { ProposalReaction } from '../../api/types.ts'
import { roomLabel } from '../../lib/inspirations.ts'
import { useOnline } from '../../lib/network.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import type { StyleReaction } from '../../lib/stylePhotos.ts'
import type { StylePhotosDraft } from '../../lib/stylePhotosDraft.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { usePreloadedPhotos } from '../../lib/usePreloadedPhotos.ts'
import { useSwipe } from '../../lib/useSwipe.ts'
import { useWakeLock } from '../../lib/useWakeLock.ts'
import { MarkIcon } from '../PhotoMarks.tsx'

const leavingMs = 280
const showsStampAfter = 24
const printsOnTable = 3

const words: Record<ProposalReaction, string> = { like: '喜歡', dislike: '不喜歡' }

type Props = {
  draft: StylePhotosDraft
  onMark: (id: number, reaction: StyleReaction) => void
  onUndo: () => void
  onEnd: () => void
}

function PhotoDeck({ draft: { photos, marks }, onMark, onUndo, onEnd }: Props) {
  const at = marks.length
  const online = useOnline()
  const [leaving, setLeaving] = useState<{ id: number; reaction: StyleReaction } | null>(null)
  const [arrived, setArrived] = useState<Record<number, boolean>>({})
  const arrive = (id: number, loaded: boolean) => setArrived((current) => ({ ...current, [id]: loaded }))
  const urlOf = (id: number) => screenUrl(inspirationPhotoUrl(id))
  usePreloadedPhotos(photos.map(({ id }) => urlOf(id)))
  useWakeLock()

  useEffect(() => {
    if (!leaving) {
      return
    }
    const timer = window.setTimeout(() => setLeaving(null), leavingMs)
    return () => window.clearTimeout(timer)
  }, [leaving])

  function mark(reaction: StyleReaction) {
    const photo = photos[at]
    if (leaving || !photo) {
      return
    }
    setLeaving({ id: photo.id, reaction })
    onMark(photo.id, reaction)
  }

  function undo() {
    if (at > 0) {
      setLeaving(null)
      onUndo()
    }
  }

  const { offset, handlers } = useSwipe({ hasPrevious: true, hasNext: true, onStep: (step) => mark(step === -1 ? 'like' : 'dislike') })
  const endButton = useDialogKeys<HTMLButtonElement>({ ArrowRight: () => mark('like'), ArrowLeft: () => mark('dislike'), Escape: onEnd })
  const leaning: ProposalReaction | null = offset === null || Math.abs(offset) < showsStampAfter ? null : offset > 0 ? 'like' : 'dislike'
  const gone = leaving && photos.find(({ id }) => id === leaving.id)
  const table = photos.slice(at, at + printsOnTable)

  return (
    <main className="deck">
      <h1 className="visually-hidden">一起看照片</h1>
      <header className="deck__bar">
        <button ref={endButton} type="button" className="deck__end" onClick={onEnd}>
          結束
        </button>
        <div className="tape__track" aria-hidden="true">
          <div className="tape__fill" style={{ width: `${(at / photos.length) * 100}%` }} />
          <div className="tape__ticks" />
        </div>
        <p className="deck__place" role="status">
          {Math.min(at + 1, photos.length)}／{photos.length}
        </p>
      </header>
      <div className="deck__table" {...handlers}>
        {[...table].reverse().map((photo) => {
          const depth = table.indexOf(photo)
          const onTop = depth === 0
          const missing = arrived[photo.id] === false
          return (
            <div
              key={photo.id}
              className={`deck__print deck__print--${depth}${onTop && offset !== null ? ' deck__print--held' : ''}`}
              aria-hidden={!onTop}
              style={onTop && offset !== null ? { transform: `translateX(${offset}px) rotate(${offset / 24}deg)` } : undefined}
            >
              {onTop && !arrived[photo.id] && <p className="deck__wait">{missing ? '這張沒載到，先略過' : '載入中…'}</p>}
              <img
                key={String(online)}
                src={urlOf(photo.id)}
                alt={`第 ${at + depth + 1} 張${photo.room && `，${roomLabel(photo.room)}`}`}
                hidden={missing}
                draggable={false}
                onError={() => arrive(photo.id, false)}
                onLoad={() => arrive(photo.id, true)}
              />
              {onTop && leaning && <span className={`deck__stamp deck__stamp--${leaning}`}>{words[leaning]}</span>}
            </div>
          )
        })}
        {gone && leaving && (
          <div key={`gone-${gone.id}`} className={`deck__print deck__print--gone deck__print--${leaving.reaction}`} aria-hidden="true">
            <img src={urlOf(gone.id)} alt="" draggable={false} />
          </div>
        )}
      </div>
      <div className="deck__answers" role="group" aria-label="這張喜歡嗎">
        {(['dislike', 'like'] as const).map((reaction) => (
          <button key={reaction} type="button" className={`deck__answer deck__answer--${reaction}${leaning === reaction ? ' deck__answer--leaning' : ''}`} aria-disabled={leaving !== null} onClick={() => mark(reaction)}>
            <MarkIcon reaction={reaction} />
            {words[reaction]}
          </button>
        ))}
        <button type="button" className="deck__other" disabled={at === 0} onClick={undo}>
          回上一張
        </button>
        <button type="button" className="deck__other" aria-disabled={leaving !== null} onClick={() => mark('skip')}>
          略過
        </button>
      </div>
    </main>
  )
}

export default PhotoDeck
