import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/client.ts'
import type { PunchItem, PunchRoom } from '../../api/types.ts'
import { mainPhotoOf, markOn } from '../../lib/photoMark.ts'
import { punchAnchor } from '../../lib/planPins.ts'
import { type TradeGroup, tradeWho } from '../../lib/punch.ts'
import { keepGrouping, keptGrouping, openGroups, type PunchGrouping, punchStateOf, punchStates } from '../../lib/punchBoard.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import MarkedPhoto from '../MarkedPhoto.tsx'
import PunchDetail from './PunchDetail.tsx'

type Props = {
  caseId: number
  items: PunchItem[]
  rooms: PunchRoom[]
  tradeGroups: TradeGroup[]
  run: (action: () => Promise<unknown>) => Promise<boolean>
  error: string
  onDispatch: (tradeKey: string) => void
}

const groupings: { grouping: PunchGrouping; label: string }[] = [
  { grouping: 'room', label: '依空間' },
  { grouping: 'trade', label: '依工種' },
]

function linkedItem(): number {
  const [, id] = /^#punch-(\d+)$/.exec(window.location.hash) ?? []
  return Number(id ?? 0)
}

function openedIn(state: unknown): number {
  const opened = (state as { punchItem?: unknown } | null)?.punchItem
  return typeof opened === 'number' ? opened : 0
}

function PunchTile({ item, grouping, onOpen }: { item: PunchItem; grouping: PunchGrouping; onOpen: () => void }) {
  const photoId = mainPhotoOf(item)
  const state = punchStateOf(item)
  const about = (grouping === 'room' ? item.trade : item.location).trim()
  return (
    <li id={punchAnchor(item.id)}>
      <button type="button" className={`punch-tile punch-tile--${state}`} onClick={onOpen}>
        {photoId ? (
          <MarkedPhoto src={thumbUrl(photoUrl(photoId))} alt="" mark={markOn(item, photoId)} frame={1} />
        ) : (
          <span className="punch-tile__words" aria-hidden="true">
            {item.description}
          </span>
        )}
        {state !== 'open' && <span className="punch-tile__state">{punchStates[state]}</span>}
        <strong>{item.description}</strong>
        <span className="punch-tile__about">{[about, state === 'open' && item.recheck ? '複驗沒過' : ''].filter(Boolean).join('，') || '沒填工種'}</span>
      </button>
    </li>
  )
}

function PunchBoard({ caseId, items, rooms, tradeGroups, run, error, onDispatch }: Props) {
  const [grouping, setGrouping] = useState(keptGrouping)
  const [only, setOnly] = useState('')
  const [linked, setLinked] = useState(linkedItem)
  const location = useLocation()
  const navigate = useNavigate()
  const groups = openGroups(items, rooms, grouping)
  const passed = items.filter(({ status }) => status === 'fixed')
  const chosen = groups.some(({ name }) => name === only) ? only : ''
  const opened = items.find(({ id }) => id === (openedIn(location.state) || linked))

  const { pathname, search, hash, state } = location
  const open = (id: number) => void navigate({ pathname, search, hash }, { state: { ...(state as object | null), punchItem: id } })

  function close() {
    setLinked(0)
    if (openedIn(state)) {
      void navigate(-1)
    }
  }

  function groupBy(next: PunchGrouping) {
    keepGrouping(next)
    setGrouping(next)
    setOnly('')
  }

  const tiles = (listed: PunchItem[]) => (
    <ul className="punch-tiles">
      {listed.map((item) => (
        <PunchTile key={item.id} item={item} grouping={grouping} onOpen={() => open(item.id)} />
      ))}
    </ul>
  )
  const sendTo = (group: TradeGroup, short: boolean) => {
    const who = `${tradeWho(group)}（${group.items.length}）`
    return (
      <button key={group.tradeKey} type="button" className="chip-link" aria-label={group.tradeKey ? `傳給${who}` : `傳${who}`} onClick={() => onDispatch(group.tradeKey)}>
        {short ? `傳給師傅（${group.items.length}）` : who}
      </button>
    )
  }

  return (
    <div className="punch-board">
      {groups.length > 0 && (
        <div className="segmented" role="group" aria-label="怎麼分組">
          {groupings.map(({ grouping: choice, label }) => (
            <button key={choice} type="button" className={`segmented__option${choice === grouping ? ' segmented__option--active' : ''}`} aria-pressed={choice === grouping} onClick={() => groupBy(choice)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {grouping === 'room' && tradeGroups.length > 0 && (
        <div className="send-row" role="group" aria-label="把待改善的項目傳給師傅">
          <span className="muted">傳給</span>
          {tradeGroups.map((group) => sendTo(group, false))}
        </div>
      )}
      <div className="punch-board__columns">
        {groups.length > 1 && (
          <nav className="punch-board__rooms" aria-label={grouping === 'room' ? '只看一間' : '只看一個工種'}>
            {[{ name: '', count: groups.reduce((sum, group) => sum + group.items.length, 0) }, ...groups.map((group) => ({ name: group.name, count: group.items.length }))].map(({ name, count }) => (
              <button key={name} type="button" aria-pressed={name === chosen} onClick={() => setOnly(name)}>
                <span>{name || '全部'}</span>
                <span>{count}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="punch-board__items">
          {groups
            .filter(({ name }) => !chosen || name === chosen)
            .map(({ name, items: own }) => {
              const group = grouping === 'trade' ? tradeGroups.find(({ tradeKey }) => (tradeKey ? sameTrade(tradeKey, name) : own[0].trade.trim() === '')) : undefined
              return (
                <section key={name} aria-label={name}>
                  <h3 className="punch-board__title">
                    <span>
                      {name} <span className="muted">{own.length}</span>
                    </span>
                    {group && sendTo(group, true)}
                  </h3>
                  {tiles(own)}
                </section>
              )
            })}
          {passed.length > 0 && (
            <details className="fold-list">
              <summary>複驗通過 {passed.length} 項</summary>
              {tiles(passed)}
            </details>
          )}
        </div>
      </div>
      {opened && <PunchDetail key={opened.id} caseId={caseId} item={opened} run={run} error={error} onEdit={() => setLinked(opened.id)} onClose={close} />}
    </div>
  )
}

export default PunchBoard
