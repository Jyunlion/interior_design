import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { OpenQuotePrices, RepricedLine } from '../../api/priceCheck.ts'
import { formatQuantity, unbrokenMoney } from '../../lib/format.ts'
import { amountAdded, follows, isOwn, linePrices, marginSteps, repriceOf } from '../../lib/priceCheck.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import MarginScale from './MarginScale.tsx'
import PriceStep from './PriceStep.tsx'

function lineName({ name, brandModel, space }: RepricedLine): string {
  return `${[name, brandModel].filter(Boolean).join(' ')}${space ? `（${space}）` : ''}`
}

function Line({ line, to }: { line: RepricedLine; to: { price: number; cost: number } }) {
  return (
    <>
      <span>
        {lineName(line)}{' '}
        <span className="muted price-line__quantity">
          {formatQuantity(line.quantityMilli)} {line.unit}
        </span>
        {line.usualPrice && ' '}
        {line.usualPrice && <span className="muted price-line__quantity">只降給這位客人，平常 {unbrokenMoney(line.usualPrice)}</span>}
      </span>
      <span className="price-line__steps">
        {to.price !== line.price && <PriceStep label="單價" from={line.price} to={to.price} blank="未定價" />}
        {to.cost !== line.cost && <PriceStep label="成本" from={line.cost} to={to.cost} blank="沒填" />}
      </span>
    </>
  )
}

const ownPart = ({ ownPrice, ownCost, price, cost, newPrice, newCost }: RepricedLine) => ({ price: ownPrice ? newPrice : price, cost: ownCost ? newCost : cost })

type DraftProps = {
  quote: OpenQuotePrices
  target: number
  unsaved: boolean
  left: boolean
  replaced: (line: RepricedLine) => boolean
  onLeave: (left: boolean) => void
  onReplace: (line: RepricedLine, replace: boolean) => void
}

export function DraftPrices({ quote, target, unsaved, left, replaced, onLeave, onReplace }: DraftProps) {
  const planned = repriceOf(quote, replaced)
  const added = amountAdded(quote, planned)
  const following = quote.lines.filter(follows)
  const own = quote.lines.filter(isOwn)
  const nothing = planned.lines.length === 0
  const path = quotePath(quote.quoteId, quote.caseId)
  return (
    <li className="price-quote">
      <label className="price-quote__head">
        <input type="checkbox" checked={!left && !nothing && !unsaved} disabled={nothing || unsaved} onChange={(event) => onLeave(!event.target.checked)} />
        <span className="group__main">
          <strong>{quote.caseName}</strong>
          <span className="muted">第 {quote.version} 版草稿</span>
        </span>
        {!unsaved && added !== 0 && (
          <span className="price-quote__added">
            報價{added > 0 ? '多' : '少'} {unbrokenMoney(Math.abs(added))}
            {quote.taxRate > 0 && <span className="muted">未稅</span>}
          </span>
        )}
      </label>
      {unsaved ? (
        <div className="notice notice--warning notice--action">
          <span>這份有還沒存的修改，先存好再回來更新。</span>
          <Link className="button button--secondary button--small" to={path}>
            去儲存
          </Link>
        </div>
      ) : (
        <>
          <MarginScale steps={marginSteps(quote, replaced)} target={target} />
          {own.length > 0 && (
            <fieldset className="price-own">
              <legend>不是項目庫原價的 {own.length} 項，沒勾就不動</legend>
              {own.map((line) => (
                <label key={line.position} className="price-line">
                  <input type="checkbox" checked={replaced(line)} onChange={(event) => onReplace(line, event.target.checked)} />
                  <Line line={line} to={ownPart(line)} />
                </label>
              ))}
            </fieldset>
          )}
          {following.length > 0 && (
            <details className="price-lines">
              <summary>跟著更新的 {following.length} 項</summary>
              <ul>
                {following.map((line) => (
                  <li key={line.position} className="price-line">
                    <Line line={line} to={linePrices(line, false)} />
                  </li>
                ))}
              </ul>
            </details>
          )}
          <Link className="price-quote__open" to={path} aria-label={`打開報價：${quote.caseName}`}>
            打開報價 ›
          </Link>
        </>
      )}
    </li>
  )
}

export function SentPrices({ quote, target, action }: { quote: OpenQuotePrices; target: number; action: ReactNode }) {
  return (
    <li className="price-quote">
      <div className="price-quote__head">
        <span className="group__main">
          <strong>{quote.caseName}</strong>
          <span className="muted">
            第 {quote.version} 版，{quote.lines.length} 項用到
          </span>
        </span>
      </div>
      <MarginScale steps={marginSteps(quote, () => false)} target={target} />
      {action}
    </li>
  )
}
