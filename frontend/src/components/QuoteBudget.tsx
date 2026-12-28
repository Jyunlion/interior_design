import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { budgetGap, budgetVerdict, topTrades, type BudgetGap, type TradeShare } from '../lib/budgetGap.ts'
import Money from './Money.tsx'

const stateLabels: Record<BudgetGap['state'], string> = {
  unpriced: '還沒報價',
  within: '在預算內',
  slightlyOver: '超出 10% 以內',
  over: '超出超過 10%',
}

type Props = {
  budget: number | undefined
  budgetText?: string
  total: number
  quoteLabel?: string
  items?: { trade: string; amount: number }[]
  note?: string
  trialPath?: (trade: string) => string
  action?: ReactNode
}

function TradeRow({ trade: { trade, amount, percent }, to }: { trade: TradeShare; to?: string }) {
  const figures = (
    <>
      <span>{trade}</span>
      <span>
        <Money amount={amount} />
        <span className="muted">（佔 {percent}%）</span>
        {to && <span aria-hidden="true"> ›</span>}
      </span>
    </>
  )
  return to ? <Link to={to}>{figures}</Link> : figures
}

function QuoteBudget({ budget, budgetText, total, quoteLabel, items, note, trialPath, action }: Props) {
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
        {quoteLabel && (
          <span>
            {quoteLabel} <Money amount={gap.total} />
          </span>
        )}
        {gap.state !== 'unpriced' && <strong className="budget-gap__diff">{budgetVerdict(gap)}</strong>}
      </p>
      {budgetText && <p className="muted budget-gap__note">業主在需求調查填「{budgetText}」</p>}
      {note && <p className="muted budget-gap__note">{note}</p>}
      {trades.length > 0 && (
        <details className="budget-gap__trades">
          <summary>金額最大的 {trades.length} 個工種</summary>
          <ol>
            {trades.map((trade) => (
              <li key={trade.trade}>
                <TradeRow trade={trade} to={trialPath?.(trade.trade)} />
              </li>
            ))}
          </ol>
          <p className="hint">未扣折讓、未稅</p>
        </details>
      )}
      {action}
    </section>
  )
}

export default QuoteBudget
