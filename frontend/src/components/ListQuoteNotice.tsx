import type { DraftItem } from '../lib/items.ts'
import { applyChanges, changesSince, keepQuoted, type ListedForQuote, type QuoteList } from '../lib/listQuote.ts'
import '../styles/list-quote.css'

type Props = { list: QuoteList; listed: ListedForQuote | null; items: DraftItem[]; onChange: (items: DraftItem[]) => void }

function ListQuoteNotice({ list, listed, items, onChange }: Props) {
  const changes = listed ? changesSince(list, items, listed.counts) : []
  if (changes.length === 0) {
    return null
  }
  const requantified = changes.some(({ detailOnly }) => !detailOnly)
  const removes = changes.some(({ now }) => now === 0)
  return (
    <section className="notice notice--warning list-changes" aria-label={`${list.name}改過了`}>
      <p>{list.name}改過了，{requantified ? '報價還是原本的數量：' : '報價數量不用改，但明細還是舊的：'}</p>
      <ul>
        {changes.map((change) => (
          <li key={change.key}>{list.changeText(change)}</li>
        ))}
      </ul>
      {removes && <p className="hint">按「更新報價」會拿掉表上沒有的項目。</p>}
      <div className="button-row button-row--split">
        {requantified && (
          <button type="button" className="button button--secondary" onClick={() => onChange(keepQuoted(list, items, changes))}>
            維持報價數量
          </button>
        )}
        <button type="button" className="button button--secondary" onClick={() => onChange(applyChanges(list, items, changes))}>
          {requantified ? '更新報價' : '更新明細'}
        </button>
      </div>
    </section>
  )
}

export default ListQuoteNotice
