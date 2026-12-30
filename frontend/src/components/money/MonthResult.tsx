import { useState } from 'react'
import { Link } from 'react-router'
import type { MonthMoney } from '../../api/types.ts'
import { monthName } from '../../lib/dateText.ts'
import { monthResultText } from '../../lib/monthTrend.ts'
import Money from '../Money.tsx'
import MoneyTrend, { TrendBars } from './MoneyTrend.tsx'

function Trend({ months, picked, onPick }: { months: MonthMoney[]; picked: string; onPick: (month: string) => void }) {
  return (
    <MoneyTrend label="近六個月收支" months={months}>
      {(month, peak) => (
        <button key={month.month} type="button" className="money-trend__month" aria-pressed={month.month === picked} aria-label={monthResultText(month)} onClick={() => onPick(month.month)}>
          <TrendBars month={month} peak={peak} />
          <span>{monthName(month.month)}</span>
        </button>
      )}
    </MoneyTrend>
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
          <span className="figure__label money-key money-key--received">{name}已收</span>
          <Money className="month-result__value" amount={shown.received} />
        </Link>
        <Link to={report}>
          <span className="figure__label money-key money-key--spent">{name}支出</span>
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
