import { useState } from 'react'
import type { DraftItem } from '../lib/items.ts'
import { usesSpaces } from '../lib/itemSpaces.ts'
import { type SpaceOffer, spaceGaps, withOfferedSpaces } from '../lib/spaceGaps.ts'
import Money from './Money.tsx'
import '../styles/quote-exclusions.css'

type Props = { items: DraftItem[]; rooms: string[]; onChange: (items: DraftItem[]) => void }

function QuoteSpaceGaps({ items, rooms, onChange }: Props) {
  const [placed, setPlaced] = useState<SpaceOffer[]>([])
  const gaps = spaceGaps(items, rooms)
  const undoable = placed.filter(({ key, space }) => items.some((item) => item.key === key && item.space === space))
  if (!gaps && undoable.length === 0) {
    return null
  }

  function place(offers: SpaceOffer[]) {
    setPlaced(offers)
    onChange(withOfferedSpaces(items, offers))
  }

  function undo() {
    const keys = new Set(undoable.map(({ key }) => key))
    onChange(items.map((item) => (keys.has(item.key) ? { ...item, space: '' } : item)))
    setPlaced([])
  }

  return (
    <section className="unplaced" aria-label="還沒標空間的項目">
      {gaps && usesSpaces(items) && (
        <p className="unplaced__sum">
          <span>還沒標空間 {gaps.count} 項</span>
          {gaps.share < 100 && (
            <span>
              <Money amount={gaps.amount} />
              {gaps.share > 0 && <span className="muted">　{gaps.share}%</span>}
            </span>
          )}
        </p>
      )}
      {gaps && gaps.offers.length > 0 && (
        <div className="unplaced__offer">
          <h3>{gaps.offers.length > 1 ? `這 ${gaps.offers.length} 項做在這裡嗎？` : '這一項做在這裡嗎？'}</h3>
          <ul>
            {gaps.offers.map(({ key, name, space }) => (
              <li key={key}>
                <span>{name}</span>
                <span className="unplaced__space">{space}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="button button--secondary button--small" onClick={() => place(gaps.offers)}>
            標上空間
          </button>
        </div>
      )}
      {undoable.length > 0 && (
        <div className="notice notice--action" role="status">
          <span>已替 {undoable.length} 項標上空間</span>
          <button type="button" className="button button--quiet button--small" onClick={undo}>
            復原
          </button>
        </div>
      )}
    </section>
  )
}

export default QuoteSpaceGaps
