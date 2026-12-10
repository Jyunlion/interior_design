import { type DraftItem, draftMargin } from '../lib/items.ts'
import { useTargetMargin } from '../lib/targetMargin.ts'
import Money from './Money.tsx'

function QuoteMargin({ drafts, discount, editable }: { drafts: DraftItem[]; discount: number; editable: boolean }) {
  const margin = draftMargin(drafts, discount)
  const target = useTargetMargin()
  if (margin.cost === 0) {
    return editable ? <p className="hint">點項目填「成本單價」，這裡會算出預估毛利（只有你看得到）。</p> : null
  }
  return (
    <section className="stack" aria-label="預估毛利">
      <dl className="figure-list">
        <div>
          <dt>預估成本</dt>
          <dd>
            <Money amount={margin.cost} />
          </dd>
        </div>
        <div className="figure-list__total">
          <dt>預估毛利{margin.percent !== null && `（${margin.percent}%）`}</dt>
          <dd>
            <Money amount={margin.revenue - margin.cost} />
          </dd>
        </div>
      </dl>
      {margin.missingCost > 0 && <p className="hint">還有 {margin.missingCost} 項沒填成本，實際毛利會比這裡低。</p>}
      {margin.percent !== null && margin.percent < target && (
        <p className="notice notice--warning" role="status">
          預估毛利低於 {target}%，送出前再確認一次單價。
        </p>
      )}
    </section>
  )
}

export default QuoteMargin
