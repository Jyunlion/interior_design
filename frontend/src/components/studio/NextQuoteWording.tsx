import { Link } from 'react-router'
import { nextQuoteApi } from '../../api/nextQuote.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ClampedNote from '../ClampedNote.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'

function NextQuoteWording({ validDays }: { validDays: number }) {
  const next = useLoaded(`next-quote:${validDays}`, nextQuoteApi.terms)
  const from = next.value?.from
  const draft = from?.status === 'draft'
  return (
    <section className="card stack next-quote" aria-labelledby="next-quote-title">
      <h3 id="next-quote-title">備註與條款</h3>
      {next.phase === 'loading' && <p className="muted">載入中…</p>}
      {next.phase === 'failed' && <LoadRetryNotice text="沒載入下一份報價會用的條款。" onRetry={next.reload} />}
      {next.value && (
        <>
          <div className="next-quote__terms">
            <ClampedNote text={next.value.terms} about="備註與條款" />
          </div>
          {from ? (
            <>
              <p className="hint">
                新案子會照抄最近一份：{from.caseName}・第 {from.version} 版。{!draft && '這份已經傳出去，要換寫法就在下一份報價改，之後都照新的。'}
              </p>
              <Link className="button button--secondary button--small" to={quotePath(from.quoteId, from.caseId)}>
                {draft ? '到這份報價修改' : '看這份報價'}
              </Link>
            </>
          ) : (
            <p className="hint">第一份報價會先帶這些。在報價裡改過，之後的新案子就照你改的。</p>
          )}
          <p className="hint">「報價不含」每案不同，不會自動帶；在報價裡點常寫的就加上。</p>
        </>
      )}
    </section>
  )
}

export default NextQuoteWording
