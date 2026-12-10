import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, Quote } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'

function QuotesTab({ caseData }: { caseData: Case }) {
  const [quotes, setQuotes] = useState<Quote[] | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api
      .listQuotes(caseData.id)
      .then(setQuotes)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  const open = quotes?.find((quote) => quote.status !== 'confirmed')
  const hasConfirmed = quotes?.some((quote) => quote.status === 'confirmed') ?? false

  async function handleCreate() {
    try {
      const quote = await api.createQuote(caseData.id)
      navigate(`/quotes/${quote.id}`)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section className="stack">
      <ErrorText message={error} />
      {quotes?.length === 0 && <p className="empty">還沒有報價。從項目庫挑項目，幾分鐘就能做好第一版。</p>}
      {quotes && quotes.length > 0 && (
        <ul className="group">
          {quotes.map((quote) => (
            <li key={quote.id}>
              <Link className="group__link" to={`/quotes/${quote.id}`}>
                <span className="group__main">
                  <span className="group__title">
                    第 {quote.version} 版 <StatusBadge status={quote.status} />
                  </span>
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
            <button type="button" className="button button--primary" onClick={handleCreate}>
              {hasConfirmed ? '建立新版本報價（複製已確認版）' : '建立報價'}
            </button>
          )}
        </ActionBar>
      )}
    </section>
  )
}

export default QuotesTab
