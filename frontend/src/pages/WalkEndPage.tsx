import { Link } from 'react-router'
import { photoUrl, thumbUrl } from '../api/client.ts'
import MarkedPhoto from '../components/MarkedPhoto.tsx'
import PageHeader from '../components/PageHeader.tsx'
import CrewSends from '../components/walk/CrewSends.tsx'
import WalkLoad from '../components/walk/WalkLoad.tsx'
import { mainPhotoOf, markOn } from '../lib/photoMark.ts'
import { openItemsByTrade, punchMessage } from '../lib/punch.ts'
import { foundThisRound, itemsByRoom, looked, notLookedAt, stillSending, walkRooms } from '../lib/punchWalk.ts'
import { type OpenWalk, usePunchWalk, walkPath } from '../lib/usePunchWalk.ts'

const thumbsShown = 4

function WalkEnd({ of, rooms: stored, items, drafts }: OpenWalk) {
  const found = foundThisRound(items, stored)
  const rooms = walkRooms({ rooms: stored, items, drafts })
  const missed = notLookedAt(rooms)
  const waiting = stillSending(drafts)
  const total = found.length + drafts.filter(({ kind }) => kind === 'punch').length
  const byRoom = itemsByRoom(found, stored)
  const listed = [...rooms.filter(looked).map(({ name }) => name), ...byRoom.map(({ name }) => name)].filter((name, index, names) => names.indexOf(name) === index)

  return (
    <main className="page page--with-bar">
      <PageHeader title={total > 0 ? `這次記下 ${total} 項` : '走完了'} backTo={walkPath(of.id)} />
      {missed.length > 0 && (
        <div className="notice notice--warning notice--action">
          <span>
            還有 {missed.length} 間沒看：{missed.join('、')}
          </span>
          <Link className="button button--secondary button--small" to={walkPath(of.id, missed[0])}>
            去看{missed[0]}
          </Link>
        </div>
      )}
      {listed.length > 0 && (
        <ul className="group walk-rooms" aria-label="各空間">
          {listed.map((name) => {
            const own = byRoom.find((group) => group.name === name)?.items ?? []
            const count = Math.max(rooms.find((room) => room.name === name)?.found ?? 0, own.length)
            const photos = own.flatMap((item) => {
              const photoId = mainPhotoOf(item)
              return photoId ? [{ id: item.id, photoId, mark: markOn(item, photoId), description: item.description }] : []
            })
            return (
              <li key={name} className="group__item walk-rooms__row">
                <span className="group__main">
                  <span className="group__title">{name}</span>
                  <span className={count > 0 ? '' : 'walk-rooms__clear'}>{count > 0 ? `${count} 項` : '✓ 沒問題'}</span>
                </span>
                <span className="walk-rooms__photos">
                  {photos.slice(0, thumbsShown).map(({ id, photoId, mark, description }) => (
                    <MarkedPhoto key={id} src={thumbUrl(photoUrl(photoId))} alt={`${name} ${description}`} mark={mark} frame={1} />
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
