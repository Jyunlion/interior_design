import type { QuoteSource } from '../api/types.ts'
import { mostSimilarFirst } from '../lib/pastQuote.ts'
import type { ItemSource } from './AddItemsSheet.tsx'
import PastQuoteRow from './PastQuoteRow.tsx'
import '../styles/quote-start.css'

type Props = {
  past: QuoteSource[] | 'failed' | null
  sources: ItemSource[]
  onPast: (source: QuoteSource | null) => void
  onLibrary: () => void
  onBlank: () => void
}

const shownPast = 3

function QuoteStart({ past, sources, onPast, onLibrary, onBlank }: Props) {
  const ranked = Array.isArray(past) ? mostSimilarFirst(past) : []
  return (
    <section className="quote-start" aria-labelledby="quote-start-title">
      <h2 id="quote-start-title">這份報價從哪裡開始？</h2>
      {past === null && <p className="muted">正在找相近的舊案…</p>}
      {past === 'failed' && (
        <button type="button" className="button button--secondary button--block" onClick={() => onPast(null)}>
          舊案沒載入，再試一次
        </button>
      )}
      {ranked.length > 0 && (
        <section className="quote-start__part" aria-label="過去的案件">
          <h3>帶入最相近的舊案</h3>
          <p className="hint">整份帶進來，數量照這次的坪數換算，單價用項目庫較新的。</p>
          <ul className="group">
            {ranked.slice(0, shownPast).map((source) => (
              <li key={source.quoteId}>
                <PastQuoteRow source={source} onOpen={() => onPast(source)} />
              </li>
            ))}
            {ranked.length > shownPast && (
              <li>
                <button type="button" className="list__button quote-start__all" onClick={() => onPast(null)}>
                  看全部 {ranked.length} 個舊案
                </button>
              </li>
            )}
          </ul>
        </section>
      )}
      <section className="quote-start__part" aria-label="其他起點">
        <h3>{ranked.length > 0 ? '或用這些開始' : '用這些開始'}</h3>
        <div className="quote-start__sources">
          {sources.map(({ label, note, onOpen }) => (
            <button key={label} type="button" className="add-items__source" onClick={onOpen}>
              {label}
              {note && <span className="muted">{note}</span>}
            </button>
          ))}
          <button type="button" className="add-items__source" onClick={onLibrary}>
            從項目庫挑
          </button>
        </div>
      </section>
      <button type="button" className="button button--secondary button--block" onClick={onBlank}>
        從空白開始
      </button>
    </section>
  )
}

export default QuoteStart
