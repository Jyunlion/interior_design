import { useState } from 'react'
import { appendReplacingBlanks, itemWithoutQuantity, type DraftItem } from '../lib/items.ts'
import { habitText, type MissingItem } from '../lib/missingItems.ts'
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

function MissingItems({ missing, items, onChange, onFillQuantity }: Props) {
  const [added, setAdded] = useState<{ key: string; name: string } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const { usual, needed, skipped, error, box, mark, onSeen } = missing
  const waiting = added && items.find((item) => item.key === added.key && !item.quantity.trim())
  if (!usual || (needed.length + skipped.length === 0 && !waiting)) {
    return null
  }
  const shown = showAll ? needed : needed.slice(0, shownAtFirst)

  function add(item: MissingItem) {
    const line = itemWithoutQuantity(item, item.unitPrice)
    onChange(appendReplacingBlanks(items, [line]))
    setAdded({ key: line.key, name: item.name })
  }

  return (
    <details ref={box} className="missing-items" onToggle={(event) => event.currentTarget.open && onSeen()}>
      <summary>
        <span className="missing-items__title">{needed.length > 0 ? `可能漏了 ${needed.length} 項` : '常報的項目都看過了'}</span>
        {usual.quotes > 0 && usual.trades.length > 0 && (
          <span className="muted">
            對照過去 {usual.quotes} 份{usual.sameHouseType && '同屋況的'}報價
          </span>
        )}
      </summary>
      {waiting && (
        <div className="notice notice--action" role="status">
          <span>已加入「{added.name}」，數量還沒填。</span>
          <button type="button" className="button button--secondary button--small" onClick={() => onFillQuantity(added.key)}>
            去填數量
          </button>
        </div>
      )}
      <ErrorText message={error} />
      <ul className="missing-items__list">
        {shown.map((item) => (
          <li key={item.keys[0]}>
            <strong>{item.title}</strong>
            {item.reason && <span>{item.reason}</span>}
            <span className="muted">{habitText(item, usual.quotes)}</span>
            <span className="missing-items__actions">
              <button type="button" className="button button--quiet button--small" aria-label={`這案不需要：${item.title}`} onClick={() => void mark(item, true)}>
                這案不需要
              </button>
              <button type="button" className="button button--secondary button--small" aria-label={`加入報價：${item.title}`} onClick={() => add(item)}>
                加入報價
              </button>
            </span>
          </li>
        ))}
      </ul>
      {needed.length > shown.length && (
        <button type="button" className="button button--quiet button--block" onClick={() => setShowAll(true)}>
          再看 {needed.length - shown.length} 項
        </button>
      )}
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
