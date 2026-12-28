import { uncostedItemsText } from '../lib/caseProfit.ts'
import { expectedMargin, marginTitle, quotedMarginName } from '../lib/expenses.ts'
import { type DraftItem, draftMargin } from '../lib/items.ts'
import { knownMargin } from '../lib/knownMargin.ts'
import { grossMargin } from '../lib/profitDrop.ts'
import { useTargetMargin } from '../lib/targetMargin.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import Money from './Money.tsx'

type Props = { name?: string; drafts: DraftItem[]; discount: number; editable: boolean }

function QuoteMargin({ name = quotedMarginName, drafts, discount, editable }: Props) {
  const { revenue, cost, missingCost, missingTrades, unpriced } = draftMargin(drafts, discount)
  const target = useTargetMargin()
  const wide = useWideScreen()
  const unpricedText = unpriced > 0 ? `還有 ${unpriced} 項沒填單價，填了才算進毛利` : ''
  if (cost === 0 && unpriced > 0 && drafts.some(({ unitCost }) => unitCost?.trim())) {
    return (
      <section className="stack" aria-label={name}>
        <p className="hint">{unpricedText}</p>
      </section>
    )
  }
  if (cost === 0) {
    return editable ? <p className="hint">{wide ? '打開「成本與毛利」填成本單價' : '點項目填「成本單價」'}，算出{name}（只有你看得到）。</p> : null
  }
  const soFar = expectedMargin(revenue, cost, missingCost > 0)
  const margin = unpriced > 0 && soFar && soFar.amount < 0 ? null : soFar
  const known = missingCost > 0 && margin ? knownMargin(drafts, discount) : null
  const knownPercent = known && grossMargin(known.revenue, known.cost).percent
  const lowest = Math.min(margin?.percent ?? target, knownPercent ?? target)
  return (
    <section className="stack" aria-label={name}>
      <dl className="figure-list">
        <div>
          <dt>{missingCost > 0 ? '報價成本（已填的）' : '報價成本'}</dt>
          <dd>
            <Money amount={cost} />
          </dd>
        </div>
        <div className="figure-list__total">
          <dt>{margin ? marginTitle(name, margin) : name}</dt>
          <dd>{margin ? <Money amount={margin.amount} /> : <span className="muted">還算不出來</span>}</dd>
        </div>
      </dl>
      {missingCost > 0 && <p className="text-warning">{uncostedItemsText(missingCost, missingTrades)}</p>}
      {unpricedText && <p className="hint">{unpricedText}</p>}
      {known && knownPercent !== null && <p>只算填了成本的 {known.items} 項，毛利 {knownPercent}%</p>}
      {lowest < target && (
        <p className="notice notice--warning" role="status">
          {(margin?.percent ?? target) < target ? name : '填了成本的項目，毛利'}低於 {target}%，送出前再確認一次單價。
        </p>
      )}
    </section>
  )
}

export default QuoteMargin
