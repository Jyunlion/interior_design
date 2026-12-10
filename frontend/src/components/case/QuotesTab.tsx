import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, Quote, QuoteSource } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { openedLabel, useLinkOpens } from '../../lib/linkOpens.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'

function QuotesTab({ caseData }: { caseData: Case }) {
  const [quotes, setQuotes] = useState<Quote[] | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const findOpen = useLinkOpens(caseData.id)

  useEffect(() => {
    api
      .listQuotes(caseData.id)
      .then(setQuotes)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  const open = quotes?.find((quote) => quote.status !== 'confirmed')
  const hasConfirmed = quotes?.some((quote) => quote.status === 'confirmed') ?? false

  async function handleCreate(copyFromQuoteId?: number) {
    try {
      const quote = await api.createQuote(caseData.id, copyFromQuoteId)
      navigate(`/quotes/${quote.id}`)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section className="stack">
      <ErrorText message={error} />
      {quotes?.length === 0 && (
        <>
          <p className="empty">還沒有報價。從項目庫挑項目，或複製類似的舊案報價再改數量，幾分鐘就能做好第一版。</p>
          <QuoteSourcePicker caseId={caseData.id} onPick={(source) => handleCreate(source.quoteId)} />
        </>
      )}
      {quotes && quotes.length > 0 && (
        <ul className="group">
          {quotes.map((quote) => (
            <li key={quote.id}>
              <Link className="group__link" to={`/quotes/${quote.id}`}>
                <span className="group__main">
                  <span className="group__title">
                    第 {quote.version} 版 <StatusBadge status={quote.status} />
                  </span>
                  {quote.status === 'sent' && <span className="muted">{openedLabel(findOpen('quote', quote.id))}</span>}
                  {quote.confirmedBy && (
                    <span className="muted">
                      {quote.confirmedBy} 於 {formatDateTime(quote.confirmedAt)} 確認
                    </span>
                  )}
                </span>
                <Money amount={quote.total} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {quotes && (
        <ActionBar>
          {open ? (
            <Link className="button button--primary" to={`/quotes/${open.id}`}>
              {open.status === 'draft' ? `繼續編輯第 ${open.version} 版報價` : `查看第 ${open.version} 版報價`}
            </Link>
          ) : (
            <button type="button" className="button button--primary" onClick={() => handleCreate()}>
              {hasConfirmed ? '建立新版本報價（複製已確認版）' : '建立報價'}
            </button>
          )}
        </ActionBar>
      )}
    </section>
  )
}

function QuoteSourcePicker({ caseId, onPick }: { caseId: number; onPick: (source: QuoteSource) => void }) {
  const [sources, setSources] = useState<QuoteSource[] | null>(null)
  const [error, setError] = useState('')

  async function handleOpen() {
    try {
      setSources(await api.listQuoteSources(caseId))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (!sources) {
    return (
      <>
        <ErrorText message={error} />
        <button type="button" className="button button--secondary" onClick={handleOpen}>
          從過去案件複製報價
        </button>
      </>
    )
  }
  if (sources.length === 0) {
    return <p className="hint">還沒有其他案件的報價可以複製。</p>
  }
  return (
    <section className="stack" aria-label="選擇要複製的報價">
      <p className="hint">複製後是新的草稿，數量和單價都可以再改。</p>
      <ul className="group">
        {sources.map((source) => (
          <li key={source.quoteId}>
            <button type="button" className="group__link" onClick={() => onPick(source)}>
              <span className="group__main">
                <span className="group__title">{source.caseName}</span>
                <span className="muted">
                  第 {source.version} 版・{source.itemCount} 項{source.areaPing > 0 ? `・${source.areaPing} 坪` : ''}
                </span>
              </span>
              <Money amount={source.total} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default QuotesTab
