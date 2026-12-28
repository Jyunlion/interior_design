import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client.ts'
import type { Quote } from '../api/types.ts'
import { toDraftItems, type DraftItem } from '../lib/items.ts'
import { loadLocalQuote } from '../lib/localDrafts.ts'
import { changeOrderFor, changesSince, hasLinesFrom, type ListedForQuote, missingFrom, type QuoteList } from '../lib/listQuote.ts'
import { needsNetworkMessage } from '../lib/network.ts'
import { listSheetPath, quotePath } from '../lib/quoteLinks.ts'
import ErrorText from './ErrorText.tsx'
import NoticeRow from './sheet/NoticeRow.tsx'
import SheetActionItem from './sheet/SheetActionItem.tsx'
import '../styles/list-quote.css'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

type Shown = { quote: Quote | null; items: DraftItem[] }

function latestQuote(quotes: Quote[]): Shown {
  const quote = quotes.reduce<Quote | null>((latest, candidate) => (latest && latest.version > candidate.version ? latest : candidate), null)
  return { quote, items: quote ? (loadLocalQuote(quote)?.drafts ?? toDraftItems(quote.items)) : [] }
}

function ListQuoteCard({ list, caseId, listed: { counts, note }, main = false, open = false }: { list: QuoteList; caseId: number; listed: ListedForQuote; main?: boolean; open?: boolean }) {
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
      const quote = await casePageApi.createQuote(caseId)
      navigate(listSheetPath(quote.id, caseId, list.sheetParam))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (counts.length === 0) {
    return null
  }
  if (!shown) {
    return error === needsNetworkMessage ? null : <ErrorText message={error} />
  }
  const { quote, items } = shown
  if (!quote) {
    return (
      <>
        <ErrorText message={error} />
        <SheetActionItem label="開報價並加入數量" order={2} main={main} disabled={busy} onSelect={() => void startQuote()} />
      </>
    )
  }
  const changes = changesSince(list, items, counts).filter(({ detailOnly }) => quote.status !== 'confirmed' || !detailOnly)
  const missing = missingFrom(list, items, counts)
  const added = hasLinesFrom(list, items)
  const draft = quote.status === 'draft'
  if (!draft && (!added || changes.length + missing.length === 0)) {
    return null
  }
  if (draft && changes.length === 0 && (!added || missing.length === 0)) {
    return added ? (
      <SheetActionItem label="看報價草稿" order={2} main={main} onSelect={() => navigate(quotePath(quote.id, caseId))} />
    ) : (
      <SheetActionItem label="把數量加到報價草稿" order={2} main={main} onSelect={() => navigate(listSheetPath(quote.id, caseId, list.sheetParam))} />
    )
  }
  return (
    <section aria-label="和報價的差異">
      <NoticeRow title={`和第 ${quote.version} 版報價${draft ? '草稿' : ''}不一樣，${changes.length + missing.length} 項`} open={open}>
        <ul>
          {changes.map((change) => (
            <li key={change.key}>{list.changeText(change)}</li>
          ))}
          {missing.map((count) => (
            <li key={count.kind}>{list.countText(count)}：報價沒有</li>
          ))}
        </ul>
        {note && <p className="hint">{note}</p>}
        {quote.status === 'sent' && <p className="hint">報價已經傳給業主，不會自動改。要改請到報價按「改成第 {quote.version + 1} 版」，更新後再傳。</p>}
        {quote.status === 'confirmed' && <p className="hint">業主確認過的報價不會改，數量有增減請開變更單。已經開過就不用再開。</p>}
        {quote.status === 'confirmed' ? (
          <Link className="button button--secondary" to={`/cases/${caseId}/change-orders/new`} state={changeOrderFor(list, changes, missing)}>
            開變更單草稿
          </Link>
        ) : (
          <Link className="button button--secondary" to={draft && changes.length === 0 ? listSheetPath(quote.id, caseId, list.sheetParam) : quotePath(quote.id, caseId)}>
            {draft ? '到報價更新' : '看報價'}
          </Link>
        )}
      </NoticeRow>
    </section>
  )
}

export default ListQuoteCard
