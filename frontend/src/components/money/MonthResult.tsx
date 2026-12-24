import { useState } from 'react'
import { Link } from 'react-router'
import type { MonthMoney } from '../../api/types.ts'
import { monthName } from '../../lib/dateText.ts'
import { formatMoney } from '../../lib/format.ts'
import { barPercent, trendPeak } from '../../lib/monthTrend.ts'
import Money from '../Money.tsx'

function Trend({ months, picked, onPick }: { months: MonthMoney[]; picked: string; onPick: (month: string) => void }) {
  const peak = trendPeak(months)
  return (
    <div className="money-trend" role="group" aria-label="近六個月收支">
      <span className="money-trend__peak" aria-hidden="true">
        {formatMoney(peak)}
      </span>
      {months.map(({ month, received, spent }) => (
        <button
          key={month}
          type="button"
          className="money-trend__month"
          aria-pressed={month === picked}
          aria-label={`${monthName(month)}：已收 ${formatMoney(received)}，支出 ${formatMoney(spent)}`}
          onClick={() => onPick(month)}
        >
          <span className="money-trend__bars">
            <span className="money-trend__bar money-trend__bar--received" style={{ height: `${barPercent(received, peak)}%` }} />
            <span className="money-trend__bar money-trend__bar--spent" style={{ height: `${barPercent(spent, peak)}%` }} />
          </span>
          <span>{monthName(month)}</span>
        </button>
      ))}
    </div>
  )
}

type Props = { months: MonthMoney[]; refundedThisMonth: boolean }

function MonthResult({ months, refundedThisMonth }: Props) {
  const latest = months[months.length - 1]
  const [picked, setPicked] = useState(latest.month)
  const shown = months.find(({ month }) => month === picked) ?? latest
  const name = monthName(shown.month)
  const report = `/money/report?month=${shown.month}`
  return (
    <section className="card stack month-result" aria-label="每月收支">
      <div className="row">
        <h2 className="month-result__title">{name}收支</h2>
        <Link className="button button--quiet button--small" to={report}>
          {name}月報
        </Link>
      </div>
      <div className="month-result__figures" aria-live="polite">
        <Link to={shown === latest ? '#collected' : report} replace={shown === latest}>
          <span className="figure__label month-result__key month-result__key--received">{name}已收</span>
          <Money className="month-result__value" amount={shown.received} />
        </Link>
        <Link to={report}>
          <span className="figure__label month-result__key month-result__key--spent">{name}支出</span>
          <Money className="month-result__value" amount={shown.spent} />
        </Link>
      </div>
      <Trend months={months} picked={shown.month} onPick={setPicked} />
      <p className="muted">
        {name}收到減付出 <Money amount={shown.received - shown.spent} />，毛利看下面
        {refundedThisMonth && shown === latest && '（已扣退給業主的款項）'}
      </p>
    </section>
  )
}

export default MonthResult
