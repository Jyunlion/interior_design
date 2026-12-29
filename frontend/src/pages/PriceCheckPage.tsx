import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { priceCheckApi, type OpenQuotePrices, type PriceCheck, type RepricedLine } from '../api/priceCheck.ts'
import { quotesApi } from '../api/quotes.ts'
import { errorMessage } from '../api/request.ts'
import type { CatalogPriceChange, RepriceQuote } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PriceStep from '../components/priceCheck/PriceStep.tsx'
import { DraftPrices, SentPrices } from '../components/priceCheck/QuotePrices.tsx'
import { caseMarginPath } from '../lib/casePlaces.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { hasLocalQuote } from '../lib/localDrafts.ts'
import { forgetPrices, pendingPrices, priceCheckPath, settlePrices } from '../lib/pendingPrices.ts'
import { repriceOf, thinItems, undoOf } from '../lib/priceCheck.ts'
import { quotePath } from '../lib/quoteLinks.ts'
import { revealMessage } from '../lib/reveal.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/price-check.css'

const shownItems = 5

type Done = { quotes: OpenQuotePrices[]; changes: RepriceQuote[] }

const lineKey = (quote: OpenQuotePrices, line: RepricedLine) => `${quote.quoteId}:${line.position}`

const namesOf = (quotes: OpenQuotePrices[]) => quotes.map(({ caseName }) => `「${caseName}」`).join('')

function ChangedItem({ item }: { item: CatalogPriceChange }) {
  return (
    <li className="price-line">
      <span>
        {[item.name, item.brandModel].filter(Boolean).join(' ')}{' '}
        <span className="muted price-line__quantity">每{item.unit}</span>
      </span>
      <span className="price-line__steps">
        {item.newPrice !== item.oldPrice && <PriceStep label="單價" from={item.oldPrice} to={item.newPrice} blank="未定價" />}
        {item.newCost !== item.oldCost && <PriceStep label="成本" from={item.oldCost} to={item.newCost} blank="沒填" />}
      </span>
    </li>
  )
}

function Changed({ check }: { check: PriceCheck }) {
  const thin = thinItems(check)
  const { items, targetPercent } = check
  return (
    <div className="desk__side price-changed">
      <section aria-label="剛調的項目">
        <h2>剛調的 {items.length} 項</h2>
        <ul>
          {items.slice(0, shownItems).map((item) => (
            <ChangedItem key={item.id} item={item} />
          ))}
        </ul>
        {items.length > shownItems && (
          <details className="price-lines">
            <summary>另 {items.length - shownItems} 項</summary>
            <ul>
              {items.slice(shownItems).map((item) => (
                <ChangedItem key={item.id} item={item} />
              ))}
            </ul>
          </details>
        )}
      </section>
      {thin.length > 0 && (
        <section className="price-thin" aria-label="單價要不要跟著調">
          <h2>成本漲了，單價沒動，低於目標毛利 {targetPercent}%</h2>
          <ul>
            {thin.map(({ item, percent, enough }) => (
              <li key={item.id}>
                {item.name}剩 <strong>{percent}%</strong>，單價要 {unbrokenMoney(enough)} 才夠
              </li>
            ))}
          </ul>
          <Link to="/catalog">回項目庫改單價 ›</Link>
        </section>
      )}
    </div>
  )
}

function Signed({ signed }: { signed: PriceCheck['signed'] }) {
  return (
    <section className="stack" aria-label="已簽的報價">
      <h2>已經簽了，價錢不會變</h2>
      <ul className="price-quotes">
        {signed.map(({ caseId, caseName, profit, profitAfter, atMost }) => (
          <li key={caseId}>
            <Link className="price-signed" to={caseMarginPath(caseId, false)}>
              <span className="group__main">
                <strong>{caseName}</strong>
                <span className="muted">
                  預估毛利{atMost ? '最多剩' : '剩'} {unbrokenMoney(profitAfter)}
                </span>
              </span>
              <span className={profitAfter < profit ? 'text-danger' : undefined}>
                {profitAfter < profit ? '少' : '多'} {unbrokenMoney(Math.abs(profit - profitAfter))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Check({ check, reload }: { check: PriceCheck; reload: () => void }) {
  const navigate = useNavigate()
  const [left, setLeft] = useState<number[]>([])
  const [replaced, setReplaced] = useState<string[]>([])
  const arrived: { done?: Done } | null = useLocation().state
  const done = arrived?.done ?? null
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const news = useRef<HTMLDivElement>(null)
  const drafts = check.open.filter(({ status }) => status === 'draft')
  const sent = check.open.filter(({ status }) => status === 'sent')
  const isReplaced = (quote: OpenQuotePrices) => (line: RepricedLine) => replaced.includes(lineKey(quote, line))
  const chosen = drafts
    .filter(({ quoteId }) => !left.includes(quoteId) && !hasLocalQuote(quoteId))
    .map((quote) => ({ quote, change: repriceOf(quote, isReplaced(quote)) }))
    .filter(({ change }) => change.lines.length > 0)

  useEffect(() => {
    if (done || message) {
      revealMessage(news.current)
    }
  }, [done, message])

  function setDone(next: Done | null) {
    void navigate(priceCheckPath, { replace: true, state: next && { done: next } })
  }

  async function run(act: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await act()
      reload()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const update = () =>
    run(async () => {
      const { updated, skipped } = await priceCheckApi.reprice({ quotes: chosen.map(({ change }) => change) })
      const written = chosen.filter(({ quote }) => updated.includes(quote.quoteId))
      setDone(written.length > 0 ? { quotes: written.map(({ quote }) => quote), changes: written.map(({ change }) => change) } : null)
      setMessage(skipped.length > 0 ? `${namesOf(chosen.map(({ quote }) => quote).filter(({ quoteId }) => skipped.includes(quoteId)))}的內容剛改過，這次沒有更新，請再看一次。` : '')
      if (written.length > 0) {
        settlePrices(true)
      }
      setReplaced([])
    })

  const undo = ({ quotes, changes }: Done) =>
    run(async () => {
      const { skipped } = await priceCheckApi.reprice({ quotes: changes.map(undoOf) })
      settlePrices(false)
      setDone(null)
      setMessage(skipped.length > 0 ? `${namesOf(quotes.filter(({ quoteId }) => skipped.includes(quoteId)))}後來又改過，保留現在的內容。` : '已復原，草稿是原本的價錢。')
    })

  const revise = (quote: OpenQuotePrices) =>
    run(async () => {
      await quotesApi.reviseQuote(quote.quoteId)
      setMessage(`「${quote.caseName}」第 ${quote.version + 1} 版草稿開好了，更新後記得再傳給業主。`)
    })

  function finish() {
    forgetPrices()
    void navigate('/catalog')
  }

  return (
    <>
      <Changed check={check} />
      <div className="desk__main price-main">
        <div ref={news} className="stack price-main__news" hidden={!done && !message}>
          {done && (
            <div className="notice notice--done price-done">
              <div className="price-done__head">
                <strong role="status">✓ 已更新 {done.quotes.length} 份草稿</strong>
                <button type="button" className="button button--quiet button--small" aria-label="復原剛更新的草稿" disabled={busy} onClick={() => void undo(done)}>
                  復原
                </button>
              </div>
              <ul>
                {done.quotes.map((quote) => (
                  <li key={quote.quoteId}>
                    <Link to={quotePath(quote.quoteId, quote.caseId)}>看{quote.caseName}的報價 ›</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
        </div>
        {check.open.length === 0 && !done && <p className="empty">沒有還沒簽的報價用到這些項目。</p>}
        {drafts.length > 0 && (
          <section className="stack" aria-label="還在寫的報價">
            <h2>還在寫的，可以一起更新</h2>
            <ul className="price-quotes">
              {drafts.map((quote) => (
                <DraftPrices
                  key={quote.quoteId}
                  quote={quote}
                  target={check.targetPercent}
                  unsaved={hasLocalQuote(quote.quoteId)}
                  left={left.includes(quote.quoteId)}
                  replaced={isReplaced(quote)}
                  onLeave={(leave) => setLeft(leave ? [...left, quote.quoteId] : left.filter((id) => id !== quote.quoteId))}
                  onReplace={(line, replace) => setReplaced(replace ? [...replaced, lineKey(quote, line)] : replaced.filter((key) => key !== lineKey(quote, line)))}
                />
              ))}
            </ul>
          </section>
        )}
        {sent.length > 0 && (
          <section className="stack" aria-label="等業主簽的報價">
            <h2>等業主簽的，要開新版本才能改</h2>
            <p className="hint">開了新版本，業主要等你再傳一次才能簽。</p>
            <ul className="price-quotes">
              {sent.map((quote) => (
                <SentPrices
                  key={quote.quoteId}
                  quote={quote}
                  target={check.targetPercent}
                  action={
                    <button type="button" className="button button--secondary button--block" aria-label={`改成第 ${quote.version + 1} 版：${quote.caseName}`} disabled={busy} onClick={() => void revise(quote)}>
                      改成第 {quote.version + 1} 版
                    </button>
                  }
                />
              ))}
            </ul>
          </section>
        )}
        {check.signed.length > 0 && <Signed signed={check.signed} />}
        <ErrorText message={error} reveal />
      </div>
      <ActionBar>
        {chosen.length > 0 ? (
          <>
            <button type="button" className="button button--secondary" disabled={busy} onClick={finish}>
              都不用改
            </button>
            <button type="button" className="button button--primary" disabled={busy} aria-busy={busy} onClick={() => void update()}>
              {busy ? '處理中…' : `更新 ${chosen.length} 份草稿`}
            </button>
          </>
        ) : (
          <button type="button" className="button button--primary" disabled={busy} onClick={finish}>
            看完了
          </button>
        )}
      </ActionBar>
    </>
  )
}

const samplePrices: SketchRow[] = [
  { name: '信義區林小姐', detail: '木作天花板 3,200 → 3,500', end: '草稿' },
  { name: '中山區王先生', detail: '木作天花板 3,200 → 3,500', end: '等業主簽' },
]

function PriceCheckPage() {
  const [items] = useState(pendingPrices)
  const { value: check, phase, error, reload } = useLoaded(items.length > 0 ? 'price-check' : null, () => priceCheckApi.check({ items }))
  return (
    <main className="page page--with-bar page--wide desk price-check">
      <PageHeader title="調價後的報價" backTo="/catalog" />
      {items.length === 0 && (
        <div className="desk__main">
          <EmptySketch
            title="在項目庫改價後，列出還是舊價錢的報價"
            rows={samplePrices}
            action={
              <Link className="button button--primary" to="/catalog">
                去項目庫改價
              </Link>
            }
          />
        </div>
      )}
      {items.length > 0 && phase === 'loading' && <p className="muted">載入中…</p>}
      {phase === 'failed' && <LoadRetryNotice text={`讀不到用到這些項目的報價：${error}`} onRetry={reload} />}
      {check && <Check check={check} reload={reload} />}
    </main>
  )
}

export default PriceCheckPage
