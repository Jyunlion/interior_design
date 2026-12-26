import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { Quote } from '../../api/types.ts'
import { rewriteQuote, trialBase, trialContent } from '../../lib/applyQuoteTrial.ts'
import { overLimit, overLimitText } from '../../lib/clientLimit.ts'
import { formatMoney } from '../../lib/format.ts'
import { draftAmount, type DraftItem } from '../../lib/items.ts'
import { loadLocalQuote, quoteBasis } from '../../lib/localDrafts.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { signedMoney, untaxedNote } from '../../lib/selectionPrice.ts'
import { draftsWithPick, quoteChanges, quoteSpots, separateLine, usualSpot, type InQuote, type QuoteChange, type QuotePick } from '../../lib/selectionQuote.ts'
import { quoteAmounts } from '../../lib/tax.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import type { Run } from './SelectionTradeEditor.tsx'
import '../../styles/selection-quote.css'
import { quotesApi } from '../../api/quotes.ts'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'

type Offered = Extract<InQuote, { pick: QuotePick }>

type Props = { quoteId: number; limit?: number; inQuote: Offered; run: Run; onPlaced: () => void }

function heading({ state, pick }: Offered): string {
  if (state === 'left') {
    return `報價裡的這筆價差已經拿掉，要再放進去嗎？（${signedMoney(pick.target)}）`
  }
  if (state === 'changed') {
    return pick.replaced[0].id === pick.selection.id ? '價差改過了，報價還是之前的金額' : `業主改選了，報價裡還是「${pick.replaced[0].spec}」`
  }
  return pick.target > 0 ? `業主選的比報價貴，${signedMoney(pick.target)}` : `業主選的比報價便宜，${signedMoney(pick.target)}`
}

function totalOf(quote: Quote, drafts: DraftItem[]): number {
  const base = trialBase(quote, trialContent(quote))
  return quoteAmounts(drafts.reduce((sum, draft) => sum + draftAmount(draft), 0), base.discount, base.taxRate, base.designCredit).total
}

function Amounts({ before, after }: { before: number | null; after: number | null }) {
  return (
    <span className="to-quote__amounts">
      <span className="to-quote__before">{before === null ? '新增' : formatMoney(before)}</span>
      <span aria-hidden="true">→</span>
      <span className="visually-hidden">改成</span>
      <strong>{after === null ? '拿掉' : formatMoney(after)}</strong>
    </span>
  )
}

function Preview({ quote, limit, changes, before, after }: { quote: Quote; limit?: number; changes: QuoteChange[]; before: number; after: number }) {
  const over = overLimit(limit, after)
  return (
    <dl className="to-quote__changes" aria-label="報價會這樣改">
      {changes.map(({ key, name, before: old, after: next, details }) => (
        <div key={key}>
          <dt>
            {name}
            {details.map((detail) => (
              <span key={detail} className="muted">
                {detail}
              </span>
            ))}
          </dt>
          <dd>
            <Amounts before={old} after={next} />
          </dd>
        </div>
      ))}
      <div className="to-quote__total">
        <dt>報價總計{(quote.taxRate ?? 0) > 0 && '（含稅）'}</dt>
        <dd>
          <Amounts before={before} after={after} />
        </dd>
      </div>
      {over > 0 && (
        <div className="to-quote__over">
          <dt>{overLimitText(over)}</dt>
        </div>
      )}
    </dl>
  )
}

function Offer({ quote, limit, inQuote, run, onPlaced, onOutdated }: Omit<Props, 'quoteId'> & { quote: Quote; onOutdated: () => void }) {
  const navigate = useNavigate()
  const { pick } = inQuote
  const [content] = useState(() => trialContent(quote))
  const [unsaved] = useState(() => loadLocalQuote(quote) !== null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [error, setError] = useState('')
  const placing = useSingleRun()
  const { drafts } = content
  const spots = quoteSpots(drafts, pick)
  const spot = chosen ?? usualSpot(drafts, spots, pick)
  const deducting = pick.target < 0
  const ready = pick.target === 0 || spot !== ''
  const next = ready ? draftsWithPick(drafts, pick, spot) : drafts
  const picked = spots.find(({ key }) => key === spot)
  const nameOf = ({ line }: (typeof spots)[number]) => [line.space, line.name].filter(Boolean).join('・')

  async function place() {
    setError('')
    try {
      const latest = await quotesApi.getQuote(quote.id)
      if (latest.status !== quote.status || quoteBasis(latest) !== quoteBasis(quote)) {
        onOutdated()
        return
      }
      const position = drafts.findIndex(({ key }) => key === spot)
      const written = await rewriteQuote(quote, (_, current) => ({ ...current, drafts: draftsWithPick(current.drafts, pick, position < 0 ? spot : current.drafts[position].key) }))
      if (!written.saved) {
        void navigate(quotePath(written.quote.id, written.quote.caseId), { state: { quoteNotice: '選材價差已填進來，還沒存進報價。看過後請按儲存。' } })
        return
      }
      await run(() => Promise.resolve())
      onPlaced()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <>
      {deducting ? (
        spots.length > 0 && (
          <label className="field">
            <span>從報價的哪一項扣</span>
            <select className="input" value={spot} onChange={(event) => setChosen(event.target.value)}>
              {spot === '' && <option value="">請選一項</option>}
              {spots.map((option) => (
                <option key={option.key} value={option.key}>
                  {nameOf(option)}（{formatMoney(draftAmount(option.line))}）
                </option>
              ))}
            </select>
          </label>
        )
      ) : (
        spots.length > 0 && (
          <fieldset className="to-quote__ways">
            <legend className="visually-hidden">怎麼放進報價</legend>
            {[...spots.map((option) => ({ key: option.key, label: `改「${nameOf(option)}」的單價和規格` })), { key: separateLine, label: '另外加一行價差' }].map(({ key, label }) => (
              <label key={key} className="checkbox">
                <input type="radio" name={`to-quote-${pick.selection.id}`} checked={spot === key} onChange={() => setChosen(key)} />
                {label}
              </label>
            ))}
          </fieldset>
        )
      )}
      {deducting && spots.length === 0 && <p>報價裡沒有夠扣的項目，請到報價填優惠折讓，再按「不用算進報價」。</p>}
      {ready && <Preview quote={quote} limit={limit} changes={quoteChanges(drafts, next)} before={totalOf(quote, drafts)} after={totalOf(quote, next)} />}
      {picked && picked.amount !== pick.target && <p className="hint">單價只能是整數，這樣改是{signedMoney(picked.amount)}，和業主看到的{signedMoney(pick.target)}差一點。</p>}
      {unsaved && <p className="hint">這份報價還有沒儲存的修改，會一起存進去。</p>}
      {quote.status === 'sent' && <p className="hint">第 {quote.version} 版已經傳給業主，會先做成第 {quote.version + 1} 版草稿，你看過再傳。</p>}
      <ErrorText message={error} />
      {ready && (
        <button type="button" className="button button--primary button--block" disabled={placing.busy} aria-busy={placing.busy} onClick={() => void placing.run(place)}>
          {placing.busy ? '處理中…' : quote.status === 'sent' ? `放進第 ${quote.version + 1} 版報價` : inQuote.state === 'changed' ? '更新報價草稿' : '放進報價草稿'}
        </button>
      )}
    </>
  )
}

function SelectionToQuote({ quoteId, limit, inQuote, run, onPlaced }: Props) {
  const [outdated, setOutdated] = useState(false)
  const loaded = useLoaded(`to-quote:${quoteId}`, () => quotesApi.getQuote(quoteId))
  const { selection } = inQuote.pick
  const quote = loaded.value

  function reload() {
    setOutdated(true)
    loaded.reload()
  }

  return (
    <section className="to-quote stack" aria-label="放進報價">
      <h3>
        {heading(inQuote)}
        {inQuote.state !== 'changed' && untaxedNote(quote?.taxRate ?? 0)}
      </h3>
      {outdated && (
        <p className="notice" role="status">
          報價剛改過，請再看一次要改的地方。
        </p>
      )}
      {loaded.phase === 'failed' && <LoadRetryNotice text={loaded.error} onRetry={loaded.reload} />}
      {loaded.phase === 'loading' && <p className="muted">載入報價中…</p>}
      {quote && <Offer key={`${quote.status}:${quoteBasis(quote)}`} quote={quote} limit={limit} inQuote={inQuote} run={run} onPlaced={onPlaced} onOutdated={reload} />}
      {inQuote.pick.replaced.length === 0 && (
        <button type="button" className="button button--quiet button--small to-quote__skip" onClick={() => void run(() => selectionsApi.settleSelectionPrices(selection.caseId, [selection.id], true))}>
          不用算進報價
        </button>
      )}
    </section>
  )
}

export default SelectionToQuote
