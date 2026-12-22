import type { DraftItem } from '../lib/items.ts'
import { applyOutletChanges, changeText, keepQuotedQuantities, outletChanges, type OutletCount } from '../lib/outletQuote.ts'
import '../styles/outlet-quote.css'

type Props = { counts: OutletCount[] | null; items: DraftItem[]; onChange: (items: DraftItem[]) => void }

function OutletQuoteNotice({ counts, items, onChange }: Props) {
  const changes = counts ? outletChanges(items, counts) : []
  if (changes.length === 0) {
    return null
  }
  const removes = changes.some(({ now }) => now === 0)
  return (
    <section className="notice notice--warning outlet-changes" aria-label="開關插座表改過了">
      <p>開關插座表改過了，報價還是原本的數量：</p>
      <ul>
        {changes.map((change) => (
          <li key={change.key}>{changeText(change)}</li>
        ))}
      </ul>
      {removes && <p className="hint">按「更新報價」會拿掉表上沒有的項目。</p>}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => onChange(keepQuotedQuantities(items, changes))}>
          維持報價數量
        </button>
        <button type="button" className="button button--secondary" onClick={() => onChange(applyOutletChanges(items, changes))}>
          更新報價
        </button>
      </div>
    </section>
  )
}

export default OutletQuoteNotice
