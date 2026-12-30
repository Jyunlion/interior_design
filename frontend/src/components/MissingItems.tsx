import { useState } from 'react'
import { insertInSiteOrder, itemToMeasure, type DraftItem } from '../lib/items.ts'
import { habitText, type MissingItem } from '../lib/missingItems.ts'
import { tradeKey } from '../lib/tradeKey.ts'
import type { MissingItemsState } from '../lib/useMissingItems.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/missing-items.css'

type Props = {
  missing: MissingItemsState
  items: DraftItem[]
  onChange: (items: DraftItem[]) => void
  onFillQuantity: (key: string) => void
}

const shownAtFirst = 6

type RowsProps = { items: MissingItem[]; pastQuotes: number; onAdd: (item: MissingItem) => void; onSkip: (item: MissingItem) => void }

function Rows({ items, pastQuotes, onAdd, onSkip }: RowsProps) {
  return (
    <ul className="missing-items__list">
      {items.map((item) => (
        <li key={item.keys[0]}>
          <strong>{item.title}</strong>
          {item.reason && <span>{item.reason}</span>}
          <span className="muted">{habitText(item, pastQuotes)}</span>
          <span className="missing-items__actions">
            <button type="button" className="button button--quiet button--small" aria-label={`這案不需要：${item.title}`} onClick={() => onSkip(item)}>
              這案不需要
            </button>
            <button type="button" className="button button--secondary button--small" aria-label={`加入報價：${item.title}`} onClick={() => onAdd(item)}>
              加入報價
            </button>
          </span>
        </li>
      ))}
    </ul>
  )
}

function MissingItems({ missing, items, onChange, onFillQuantity }: Props) {
  const [added, setAdded] = useState<{ key: string; name: string } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const { usual, needed, lessons, main, details, title, skipped, error, box, mark, onSeen } = missing
  const line = added && items.find((item) => item.key === added.key)
  const waiting = line && !line.quantity.trim()
  if (!usual || (needed.length + skipped.length + lessons.length === 0 && !line)) {
    return null
  }
  const shown = showAll ? main : main.slice(0, shownAtFirst)

  function add(item: MissingItem) {
    const line = itemToMeasure(item, item.unitPrice)
    onChange(insertInSiteOrder(items, [line]))
    setAdded({ key: line.key, name: item.name })
  }

  return (
    <details ref={box} className="missing-items no-print" onToggle={(event) => event.currentTarget.open && onSeen()}>
      <summary>
        <span className="missing-items__title">{title}</span>
        {usual.quotes > 0 && usual.trades.length > 0 && (
          <span className="muted">
            對照過去 {usual.quotes} 份{usual.sameHouseType && '同屋況的'}報價
          </span>
        )}
      </summary>
      {added && line && !waiting && line.unit === '式' && (
        <p className="notice notice--done" role="status">
          已加入「{added.name}」{line.quantity} 式。
        </p>
      )}
      {added && waiting && (
        <div className="notice notice--action" role="status">
          <span>已加入「{added.name}」，數量還沒填。</span>
          <button type="button" className="button button--secondary button--small" onClick={() => onFillQuantity(added.key)}>
            去填數量
          </button>
        </div>
      )}
      <ErrorText message={error} />
      {lessons.length > 0 && (
        <ul className="missing-items__list" aria-label="以前報少的工種">
          {lessons.map((lesson) => (
            <li key={lesson.keys[0]} className="missing-items__lesson">
              <span>
                <strong>{lesson.trade}</strong>：{lesson.text}
              </span>
              <button type="button" className="button button--quiet button--small" aria-label={`知道了：${lesson.trade}`} onClick={() => void mark(lesson, true)}>
                知道了
              </button>
            </li>
          ))}
        </ul>
      )}
      <Rows items={shown} pastQuotes={usual.quotes} onAdd={add} onSkip={(item) => void mark(item, true)} />
      {main.length > shown.length && (
        <button type="button" className="button button--quiet button--block" onClick={() => setShowAll(true)}>
          再看 {main.length - shown.length} 項
        </button>
      )}
      {details.length > 0 && <p className="missing-items__details-title">已經有的工種，常一起報的細項</p>}
      {details.map((group) => (
        <details key={tradeKey(group.trade)} className="missing-items__more">
          <summary>
            {group.trade}　{group.items.length} 項
          </summary>
          <Rows items={group.items} pastQuotes={usual.quotes} onAdd={add} onSkip={(item) => void mark(item, true)} />
        </details>
      ))}
      {skipped.length > 0 && (
        <details className="missing-items__skipped">
          <summary>這案不需要的 {skipped.length} 項</summary>
          <ul className="missing-items__list">
            {skipped.map((item) => (
              <li key={item.keys[0]} className="missing-items__skipped-row">
                <span>{item.title}</span>
                <button type="button" className="button button--quiet button--small" aria-label={`放回清單：${item.title}`} onClick={() => void mark(item, false)}>
                  放回清單
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </details>
  )
}

export default MissingItems
