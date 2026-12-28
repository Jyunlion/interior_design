import { Link, useLocation } from 'react-router'
import MarkedPhoto from '../components/MarkedPhoto.tsx'
import PageHeader from '../components/PageHeader.tsx'
import CrewSends from '../components/walk/CrewSends.tsx'
import WalkLoad from '../components/walk/WalkLoad.tsx'
import { mainPhotoOf, markOn } from '../lib/photoMark.ts'
import { openItemsByTrade, punchMessage } from '../lib/punch.ts'
import { leftToFix, looked, notLookedAt, recordedOnWalk, stillSending, walkEndTitle, walkRooms } from '../lib/punchWalk.ts'
import { type OpenWalk, usePunchWalk, walkPath } from '../lib/usePunchWalk.ts'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'

const thumbsShown = 4

function WalkEnd({ of, rooms: stored, items, drafts }: OpenWalk) {
  const { state } = useLocation()
  const rooms = walkRooms({ rooms: stored, items, drafts })
  const missed = notLookedAt(rooms)
  const waiting = stillSending(drafts)
  const left = leftToFix(items, stored, drafts)
  const recorded = recordedOnWalk(state)
  const { title, detail } = walkEndTitle(left.total, recorded)
  const listed = [...rooms.filter(looked).map(({ name }) => name), ...left.rooms.map(({ name }) => name)].filter((name, index, names) => names.indexOf(name) === index)

  return (
    <main className="page page--with-bar">
      <PageHeader title={title} backTo={walkPath(of.id)} />
      {detail && <p className="muted">{detail}</p>}
      {missed.length > 0 && (
        <div className="notice notice--warning notice--action">
          <span>
            還有 {missed.length} 間沒看：{missed.join('、')}
          </span>
          <Link className="button button--secondary button--small" to={walkPath(of.id, missed[0])} state={{ recorded }}>
            去看{missed[0]}
          </Link>
        </div>
      )}
      {listed.length > 0 && (
        <ul className="group walk-rooms" aria-label="各空間">
          {listed.map((name) => {
            const { count, items: own } = left.rooms.find((room) => room.name === name) ?? { count: 0, items: [] }
            const clear = rooms.find((room) => room.name === name)?.clear
            const photos = own.flatMap((item) => {
              const photoId = mainPhotoOf(item)
              return photoId ? [{ id: item.id, photoId, mark: markOn(item, photoId), description: item.description }] : []
            })
            return (
              <li key={name} className="group__item walk-rooms__row">
                <span className="group__main">
                  <span className="group__title">{name}</span>
                  <span className={count === 0 && clear ? 'walk-rooms__clear' : ''}>{count > 0 ? `${count} 項` : clear ? '✓ 沒問題' : '沒有要改的'}</span>
                </span>
                <span className="walk-rooms__photos">
                  {photos.slice(0, thumbsShown).map(({ id, photoId, mark, description }) => (
                    <MarkedPhoto key={id} photoId={photoId} src={thumbUrl(photoUrl(photoId))} alt={`${name} ${description}`} mark={mark} frame={1} />
                  ))}
                  {photos.length > thumbsShown && <span className="muted">＋{photos.length - thumbsShown}</span>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <CrewSends of={of} title="傳給師傅" groups={openItemsByTrade(items)} waiting={waiting} messageOf={punchMessage} />
    </main>
  )
}

function WalkEndPage() {
  const { load, walk, caseId } = usePunchWalk()
  return walk ? <WalkEnd {...walk} /> : <WalkLoad title="走完了" load={load} backTo={walkPath(caseId)} />
}

export default WalkEndPage
