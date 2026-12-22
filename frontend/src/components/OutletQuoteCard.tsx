import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Outlet, Quote } from '../api/types.ts'
import { toDraftItems, type DraftItem } from '../lib/items.ts'
import { loadLocalQuote } from '../lib/localDrafts.ts'
import { changeText, countOutlets, countText, hasOutletLines, missingOutlets, outletChangeOrder, outletChanges } from '../lib/outletQuote.ts'
import { outletSheetPath, quotePath } from '../lib/quoteLinks.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/outlet-quote.css'

type Shown = { quote: Quote | null; items: DraftItem[] }

function latestQuote(quotes: Quote[]): Shown {
  const quote = quotes.reduce<Quote | null>((latest, candidate) => (latest && latest.version > candidate.version ? latest : candidate), null)
  return { quote, items: quote ? (loadLocalQuote(quote)?.drafts ?? toDraftItems(quote.items)) : [] }
}

function OutletQuoteCard({ caseId, outlets }: { caseId: number; outlets: Outlet[] }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    api
      .listQuotes(caseId)
      .then((quotes) => active && setShown(latestQuote(quotes)))
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseId])

  async function startQuote() {
    setBusy(true)
    try {
      const quote = await api.createQuote(caseId)
      navigate(outletSheetPath(quote.id, caseId))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  const counts = countOutlets(outlets)
  if (counts.length === 0) {
    return null
  }
  if (!shown) {
    return <ErrorText message={error} />
  }
  const { quote, items } = shown
  if (!quote) {
    return (
      <>
        <ErrorText message={error} />
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => void startQuote()}>
          開報價並加入數量
        </button>
      </>
    )
  }
  const changes = outletChanges(items, counts)
  const missing = missingOutlets(items, counts)
  const added = hasOutletLines(items)
  const draft = quote.status === 'draft'
  if (!draft && (!added || changes.length + missing.length === 0)) {
    return null
  }
  if (draft && changes.length === 0 && (!added || missing.length === 0)) {
    return (
      <Link className="button button--secondary" to={added ? quotePath(quote.id, caseId) : outletSheetPath(quote.id, caseId)}>
        {added ? `數量都在第 ${quote.version} 版報價草稿裡，看報價` : '把數量加到報價草稿'}
      </Link>
    )
  }
  return (
    <section className="notice outlet-changes" aria-label="和報價的差異">
      <p>
        和第 {quote.version} 版報價{draft ? '草稿' : ''}不一樣：
      </p>
      <ul>
        {changes.map((change) => (
          <li key={change.key}>{changeText(change)}</li>
        ))}
        {missing.map((count) => (
          <li key={count.kind}>{countText(count)}：報價沒有</li>
        ))}
      </ul>
      {quote.status === 'sent' && <p className="hint">報價已經傳給業主，不會自動改。要改請到報價撤回，更新後再傳一次。</p>}
      {quote.status === 'confirmed' && <p className="hint">業主確認過的報價不會改，數量有增減請開變更單。已經開過就不用再開。</p>}
      {quote.status === 'confirmed' ? (
        <Link className="button button--secondary" to={`/cases/${caseId}/change-orders/new`} state={outletChangeOrder(changes, missing)}>
          開變更單草稿
        </Link>
      ) : (
        <Link className="button button--secondary" to={draft && changes.length === 0 ? outletSheetPath(quote.id, caseId) : quotePath(quote.id, caseId)}>
          {draft ? '到報價更新' : '看報價'}
        </Link>
      )}
    </section>
  )
}

export default OutletQuoteCard
