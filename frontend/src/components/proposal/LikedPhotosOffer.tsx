import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { inspirationPhotoUrl, inspirationsApi } from '../../api/inspirations.ts'
import { keptPhotosApi } from '../../api/keptPhotos.ts'
import type { Inspiration } from '../../api/types.ts'
import { type ClientTaste, likedPhotos } from '../../lib/clientTaste.ts'
import { maxInspirationPicks } from '../../lib/inspirationPicks.ts'
import { colorsOfPhotos } from '../../lib/photoColors.ts'
import { bySpace, type SpacePhotos, spacesText } from '../../lib/proposalLayout.ts'
import { maxProposalPhotos } from '../../lib/proposals.ts'
import type { Loaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Props = {
  caseId: number
  taste: Loaded<ClientTaste>
  placed: number[]
  empty: boolean
  asked: boolean
  onStarted: () => void
  onPlace: (spaces: SpacePhotos[], count: number) => void
}

const previewed = 5

async function proposalSpaces(caseId: number, photos: Inspiration[]): Promise<SpacePhotos[]> {
  const items = []
  for (let from = 0; from < photos.length; from += maxInspirationPicks) {
    items.push(...(await inspirationsApi.toProposalItems(caseId, photos.slice(from, from + maxInspirationPicks).map(({ id }) => id))))
  }
  const copies = await keptPhotosApi.listOfCase(caseId)
  const roomOf = (photoId: number) => photos.find(({ id }) => id === copies.find((copy) => copy.photoId === photoId)?.inspirationId)?.room ?? ''
  return Promise.all(
    bySpace(items, ({ photoId }) => roomOf(photoId)).map(async (space) => ({ room: space.room, items: space.photos, colors: await colorsOfPhotos(space.photos.map(({ photoId }) => thumbUrl(photoUrl(photoId)))) })),
  )
}

function LikedPhotosOffer({ caseId, taste, placed, empty, asked, onStarted, onPlace }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const started = useRef(false)
  const liked = taste.value ? likedPhotos(taste.value, placed) : { ready: [], withoutConsent: 0 }
  const ready = liked.ready.slice(0, Math.max(0, maxProposalPhotos - placed.length))
  const count = ready.length

  async function place() {
    setBusy(true)
    setError('')
    try {
      const spaces = await proposalSpaces(caseId, ready)
      onPlace(spaces, spaces.reduce((sum, { items }) => sum + items.length, 0))
      taste.reload()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  const startAsked = useEffectEvent(() => {
    onStarted()
    if (count > 0) {
      void place()
    }
  })

  useEffect(() => {
    if (asked && taste.phase === 'ready' && !started.current) {
      started.current = true
      startAsked()
    }
  }, [asked, taste.phase])

  if (asked && taste.phase === 'loading') {
    return (
      <p className="muted" role="status">
        放入業主喜歡的照片…
      </p>
    )
  }
  if (count === 0) {
    return asked && taste.error ? <ErrorText message={`業主喜歡的照片沒讀到：${taste.error}`} /> : null
  }
  if (!empty) {
    return (
      <div className="stack">
        <button type="button" className="button button--quiet button--small layout-more-liked" disabled={busy} aria-busy={busy} onClick={() => void place()}>
          {busy ? '放入中…' : `放入業主喜歡的其他 ${count} 張`}
        </button>
        <ErrorText message={error} />
      </div>
    )
  }
  return (
    <section className="liked-offer" aria-label="業主喜歡的照片">
      <ul className="liked-offer__photos" aria-hidden="true">
        {ready.slice(0, previewed).map(({ id }) => (
          <li key={id}>
            <img src={thumbUrl(inspirationPhotoUrl(id))} alt="" />
          </li>
        ))}
      </ul>
      <p className="muted">{spacesText(bySpace(ready, ({ room }) => room))}</p>
      <button type="button" className="button button--primary button--block" disabled={busy} aria-busy={busy} onClick={() => void place()}>
        {busy ? '放入中…' : `放入業主喜歡的 ${count} 張`}
      </button>
      {liked.withoutConsent > 0 && <p className="hint">另外 {liked.withoutConsent} 張原案業主沒同意公開，要用再從圖庫挑。</p>}
      <ErrorText message={error} />
    </section>
  )
}

export default LikedPhotosOffer
