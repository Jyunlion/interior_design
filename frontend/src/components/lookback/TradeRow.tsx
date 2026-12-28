import { type CSSProperties, useState } from 'react'
import type { LookbackTrade } from '../../api/caseLookback.ts'
import { gapPercent, quoteLineAt, type TradeBar, tradeFigures, tradeVerdict } from '../../lib/caseLookback.ts'
import { tradeName } from '../../lib/caseProfit.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { formatNearDate, unbrokenMoney } from '../../lib/format.ts'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'

const expensesShown = 6

function Bar({ bar }: { bar: TradeBar }) {
  const style = { '--line': `${quoteLineAt}%`, '--within': `${bar.within}%`, '--over': `${bar.over}%`, '--short': `${bar.short}%`, '--thick': `${bar.height}px` } as CSSProperties
  return (
    <span className="cut" style={style} aria-hidden="true">
      {bar.within > 0 && <span className="cut__within" />}
      {bar.short > 0.5 && <span className="cut__short" />}
      {bar.over > 0 && <span className={`cut__over${bar.cut ? ' cut__over--cut' : ''}`} />}
      <span className="cut__line" />
    </span>
  )
}

function Expenses({ trade }: { trade: LookbackTrade }) {
  const [open, setOpen] = useState(false)
  const { first, hidden } = foldRows(trade.expenses, expensesShown)
  if (trade.expenses.length === 0) {
    return <p className="hint">這個工種還沒有支出紀錄。</p>
  }
  return (
    <ul className="lookback-expenses" aria-label={`${tradeName(trade.trade)}的支出`}>
      {(open ? trade.expenses : first).map((expense) => (
        <li key={expense.id}>
          <span className="lookback-expenses__what">
            <span>{expense.payee || '沒寫付給誰'}</span>
            <span className="muted">{[formatNearDate(expense.spentOn), expense.note].filter(Boolean).join('　')}</span>
          </span>
          <Money amount={expense.amount} />
        </li>
      ))}
      <MoreRows hidden={hidden} open={open} onToggle={() => setOpen(!open)} unit="筆" />
    </ul>
  )
}

function TradeRow({ trade, bar, readable }: { trade: LookbackTrade; bar?: TradeBar; readable: boolean }) {
  const verdict = tradeVerdict(trade, readable)
  const percent = gapPercent(trade)
  return (
    <li>
      <details className="lookback-trade">
        <summary>
          <span className="lookback-trade__head">
            <span className="lookback-trade__name">{tradeName(trade.trade)}</span>
            <span className={`lookback-trade__verdict lookback-trade__verdict--${verdict.tone}`}>{verdict.text}</span>
          </span>
          {bar && <Bar bar={bar} />}
          <span className="lookback-trade__figures">
            <span>{tradeFigures(trade)}</span>
            {readable && (trade.state === 'over' || trade.state === 'under') && percent !== 0 && <span>{`${percent > 0 ? '＋' : '－'}${Math.abs(percent)}%`}</span>}
          </span>
        </summary>
        <div className="lookback-trade__behind">
          {trade.recovered > 0 && (
            <p>
              比原本報價多出來的，變更單跟業主收了 {unbrokenMoney(trade.recovered)}
              {trade.gap > 0 && `，自己吸收 ${unbrokenMoney(trade.gap)}`}。
            </p>
          )}
          {trade.missingCost > 0 && <p>有 {trade.missingCost} 項沒填成本，只能和售價比。</p>}
          <Expenses trade={trade} />
        </div>
      </details>
    </li>
  )
}

export default TradeRow
