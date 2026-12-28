import { useState } from 'react'
import { Link } from 'react-router'
import type { CrewPriceQuote, CrewPriceRequest } from '../api/types.ts'
import { askMessage, changedWords, changeMessage, type PricedOld, type RankedQuote } from '../lib/crewPrices.ts'
import { formatMoney, formatShortDate, formatShortDateTime } from '../lib/format.ts'
import { newWorkOrderPath } from '../lib/workOrders.ts'
import Money from './Money.tsx'
import ShareActions from './ShareActions.tsx'
import { casesApi } from '../api/cases.ts'
import { lineTitle, quantityText } from '../lib/workOrderText.ts'

type Props = {
  caseId: number
  request: CrewPriceRequest
  ranked: RankedQuote
  changed: PricedOld | null
  busy: boolean
  onUse?: () => void
  onStopLink: () => void
  onRenewLink: () => void
  onShared: () => void
}

function statusBadge({ quote, lowest }: RankedQuote): { text: string; badge: string } | null {
  if (quote.changedAfterUse) {
    return { text: '帶入後改價', badge: 'warning' }
  }
  if (quote.used) {
    return { text: '已帶入成本', badge: 'confirmed' }
  }
  if (lowest) {
    return { text: '最低', badge: 'sent' }
  }
  if (quote.result) {
    return null
  }
  return quote.openedAt ? { text: '看過，還沒報', badge: 'sent' } : quote.sentAt ? { text: '還沒打開', badge: 'sent' } : { text: '還沒傳', badge: 'warning' }
}

const lineStates = { missing: '沒報', declined: '不做', unit_changed: '單位改了，要重報', lump: '含在總價' }

function QuotedLines({ request, quote }: { request: CrewPriceRequest; quote: CrewPriceQuote }) {
  return (
    <details className="crew-price-quote__lines">
      <summary>看各項單價</summary>
      <ul>
        {request.lines.map((line) => {
          const priced = quote.result?.lines.find((candidate) => candidate.lineId === line.id)
          return (
            <li key={line.id}>
              <span>
                {lineTitle(line)}
                <span className="muted">　{quantityText(line.quantityMilli, line.unit)}</span>
                {priced?.quantityChanged && priced.pricedUnit && <span className="text-warning">　{quote.pasted ? '師傅算' : '報價時是'} {quantityText(priced.pricedQuantityMilli, priced.pricedUnit)}</span>}
                {line.material && <span className="crew-price-quote__material muted">{line.material}</span>}
                {priced?.materialChanged && <span className="crew-price-quote__material text-warning">報價時是 {priced.pricedMaterial || '沒有帶材料'}</span>}
              </span>
              {priced?.state === 'priced' ? (
                <span className="crew-price-quote__amount">
                  <Money amount={priced.amount} />
                  <span className="muted">單價 {formatMoney(priced.unitPrice)}</span>
                </span>
              ) : (
                <span className={priced?.state === 'lump' ? 'muted' : 'text-warning'}>{lineStates[priced?.state ?? 'missing']}</span>
              )}
            </li>
          )
        })}
      </ul>
    </details>
  )
}

function CrewPriceQuoteCard({ caseId, request, ranked, changed, busy, onUse, onStopLink, onRenewLink, onShared }: Props) {
  const { quote, expired } = ranked
  const { answer, result } = quote
  const [sharing, setSharing] = useState(false)
  const badge = statusBadge(ranked)
  const sendLabel = result || quote.sentAt ? '再傳連結' : '傳給師傅'
  const useLabel = quote.changedAfterUse ? '帶入新的價錢' : '帶入成本'
  const incomplete = result !== null && result.unpriced > 0

  async function recordSent() {
    await casesApi.recordShareLinkSent(quote.shareToken).catch(() => undefined)
    onShared()
  }

  return (
    <li className={`crew-price-quote${result ? '' : ' crew-price-quote--waiting'}`}>
      <div className="crew-price-quote__head">
        <strong>{quote.crewName}</strong>
        {badge && <span className={`badge badge--${badge.badge}`}>{badge.text}</span>}
        {result && (
          <span className={`crew-price-quote__total${incomplete ? ' crew-price-quote__total--partial' : ''}`}>
            {incomplete && '不完整 '}
            <Money amount={result.total} />
          </span>
        )}
      </div>
      {answer && result && (
        <>
          <p className="muted">
            {[answer.withMaterials ? '含料' : '不含料', answer.mode === 'lump' ? '報總價' : '報單價', answer.validUntil && (expired ? `${formatShortDate(answer.validUntil)} 已過期` : `${formatShortDate(answer.validUntil)} 前有效`), quote.submittedAt && `${formatShortDateTime(quote.submittedAt)} ${quote.pasted ? '貼上' : '送出'}`].filter(Boolean).join('・')}
          </p>
          {incomplete && <p className="text-warning">少 {result.unpriced} 項沒有價錢，總價不能直接比。</p>}
          {result.outdated && !changed && <p className="text-warning">這個{answer.mode === 'lump' ? '總價' : '價錢'}不含後來加的項目。</p>}
          {result.outdated && changed && <p className="text-warning">這個{answer.mode === 'lump' ? '總價' : '價錢'}是照舊的{changedWords({ quantity: answer.mode === 'lump' && changed.quantity, material: changed.material })}報的。</p>}
          {quote.changedAfterUse && (
            <p className="text-warning">
              帶入成本時是 {formatMoney(quote.usedTotal)}，師傅後來改成 {formatMoney(result.total)}，成本還是舊的。
            </p>
          )}
          {answer.remark && <p className="pre-wrap">「{answer.remark}」</p>}
          <QuotedLines request={request} quote={quote} />
          {quote.sourceText && (
            <details className="crew-price-quote__lines">
              <summary>{quote.pasted ? '看師傅傳的原文' : '看之前貼上的原文'}</summary>
              <p className="pre-wrap">{quote.sourceText}</p>
            </details>
          )}
        </>
      )}
      <div className="crew-price-quote__actions">
        {quote.shareToken ? (
          <button type="button" className={`button button--small ${result || quote.sentAt ? 'button--quiet' : 'button--primary'}`} aria-expanded={sharing} aria-label={`${sendLabel}：${quote.crewName}`} onClick={() => setSharing(!sharing)}>
            {sendLabel}
          </button>
        ) : (
          <button type="button" className="button button--quiet button--small" disabled={busy} onClick={onRenewLink}>
            {quote.pasted ? '傳連結請他確認' : '連結已停用，重新產生'}
          </button>
        )}
        {result && onUse && (!quote.used || quote.changedAfterUse) && result.lines.some((line) => line.state === 'priced' || line.state === 'lump') && (
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`${useLabel}：${quote.crewName}`} onClick={onUse}>
            {useLabel}
          </button>
        )}
        {quote.used && (
          <Link className="button button--secondary button--small" aria-label={`做發包單：${quote.crewName}`} to={newWorkOrderPath(caseId, request.trade, quote.crewName)}>
            做發包單<span aria-hidden="true"> ›</span>
          </Link>
        )}
      </div>
      {sharing && quote.shareToken && (
        <ShareActions
          token={quote.shareToken}
          title={`只給${quote.crewName}的連結`}
          message={changed ? changeMessage(request, quote.crewName, result !== null, changed) : askMessage(request, quote.crewName)}
          previewLabel="預覽師傅畫面"
          onShared={() => void recordSent()}
          onRevoke={onStopLink}
          onClose={() => setSharing(false)}
          reveal
        />
      )}
    </li>
  )
}

export default CrewPriceQuoteCard
