import type { ReactNode } from 'react'
import { budgetGap, topTrades, type BudgetGap } from '../lib/budgetGap.ts'
import { formatMoney } from '../lib/format.ts'
import Money from './Money.tsx'

const stateLabels: Record<BudgetGap['state'], string> = {
  within: '在預算內',
  slightlyOver: '超出 10% 以內',
  over: '超出超過 10%',
}

function gapText(gap: BudgetGap): string {
  if (gap.gap === 0) {
    return `${formatMoney(0)}（剛好在預算內）`
  }
  if (gap.gap < 0) {
    return `−${formatMoney(-gap.gap)}（在預算內）`
  }
  return `+${formatMoney(gap.gap)}（超出 ${gap.overPercent}%）`
}

type Props = {
  budget: number | undefined
  total: number
  quoteLabel: string
  items?: { trade: string; amount: number }[]
  note?: string
  action?: ReactNode
}

function QuoteBudget({ budget, total, quoteLabel, items, note, action }: Props) {
  const gap = budgetGap(budget, total)
  if (!gap) {
    return null
  }
  const trades = gap.gap > 0 && items ? topTrades(items) : []
  return (
    <section className={`budget-gap budget-gap--${gap.state}`} aria-label={`業主預算比較：${stateLabels[gap.state]}`} data-state={gap.state}>
      <p className="budget-gap__line">
        <span>
          業主預算 <Money amount={gap.budget} />
        </span>
        <span aria-hidden="true">／</span>
        <span>
          {quoteLabel} <Money amount={gap.total} />
        </span>
        <span aria-hidden="true">／</span>
        <span>
          差額 <strong className="budget-gap__diff">{gapText(gap)}</strong>
        </span>
      </p>
      {note && <p className="muted budget-gap__note">{note}</p>}
      {trades.length > 0 && (
        <details className="budget-gap__trades">
          <summary>超出最多的工種</summary>
          <ol>
            {trades.map((trade) => (
              <li key={trade.trade}>
                <span>{trade.trade}</span>
                <span>
                  <Money amount={trade.amount} />
                  <span className="muted">（佔 {trade.percent}%）</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="hint">依工種小計（未扣折讓、未稅）由大到小，先看這幾項能不能調整。</p>
        </details>
      )}
      {action}
    </section>
  )
}

export default QuoteBudget
