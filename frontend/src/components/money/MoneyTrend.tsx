import type { ReactNode } from 'react'
import type { MonthMoney } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { barPercent, trendPeak } from '../../lib/monthTrend.ts'
import '../../styles/money-trend.css'

export function TrendBars({ month: { received, spent }, peak }: { month: MonthMoney; peak: number }) {
  return (
    <span className="money-trend__bars">
      <span className="money-trend__bar money-trend__bar--received" style={{ height: `${barPercent(received, peak)}%` }} />
      <span className="money-trend__bar money-trend__bar--spent" style={{ height: `${barPercent(spent, peak)}%` }} />
    </span>
  )
}

type Props<Month extends MonthMoney> = { label: string; months: Month[]; children: (month: Month, peak: number) => ReactNode }

function MoneyTrend<Month extends MonthMoney>({ label, months, children }: Props<Month>) {
  const peak = trendPeak(months)
  return (
    <div className="money-trend" role="group" aria-label={label}>
      <span className="money-trend__peak" aria-hidden="true">
        {formatMoney(peak)}
      </span>
      {months.map((month) => children(month, peak))}
    </div>
  )
}

export default MoneyTrend
