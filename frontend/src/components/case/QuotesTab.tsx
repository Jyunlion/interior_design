import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, Quote } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'

function QuotesTab({ caseData }: { caseData: Case }) {
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api
      .listQuotes(caseData.id)
      .then(setQuotes)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  const open = quotes.find((quote) => quote.status !== 'confirmed')
  const hasConfirmed = quotes.some((quote) => quote.status === 'confirmed')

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
      {open ? (
        <Link className="button button--primary button--block" to={`/quotes/${open.id}`}>
          繼續編輯第 {open.version} 版報價
        </Link>
      ) : (
        <button type="button" className="button button--primary button--block" onClick={handleCreate}>
          {hasConfirmed ? '建立新版本報價（複製已確認版）' : '建立報價'}
        </button>
      )}
      <ul className="list">
        {quotes.map((quote) => (
          <li key={quote.id}>
            <Link className="row-link" to={`/quotes/${quote.id}`}>
              <span>
                第 {quote.version} 版 <StatusBadge status={quote.status} />
                {quote.confirmedBy && (
                  <span className="muted">
                    {' '}
                    {quote.confirmedBy} 於 {formatDateTime(quote.confirmedAt)} 確認
                  </span>
                )}
              </span>
              <Money amount={quote.total} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default QuotesTab
