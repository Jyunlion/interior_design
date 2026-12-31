import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import type { CaseProfit as Profit, TradeProfit } from '../api/types.ts'
import { committedCost, committedText, marginFigure, missingCostsText, missingMaterialsText, overBudgetText, profitLevelText, profitTrades, quotedCostText, signingText, sinceSigning, tradeMaterialsText, type SinceSigning } from '../lib/caseProfit.ts'
import { expectedMargin, quotedMarginName } from '../lib/expenses.ts'
import { spentPercent, tapeRatio, unbrokenMoney } from '../lib/format.ts'
import { revealWhenSettled } from '../lib/reveal.ts'
import '../styles/money-fold.css'
import '../styles/case-money.css'
import '../styles/installment-tape.css'
import '../styles/case-profit.css'
import Money from './Money.tsx'
import { expensesApi } from '../api/expenses.ts'
import { caseProfitAnchor } from '../lib/casePlaces.ts'

export type Spending = { spent: number; unpaidCost: number; unpaid: number }

type Props = { caseId: number; profit: Profit; spending: Spending; onSeen: (seen: Profit | null) => void; children?: ReactNode }

function CaseProfit({ caseId, profit, spending, onSeen, children }: Props) {
  const arrived = useLocation().hash === `#${caseProfitAnchor}`
  const [open, setOpen] = useState(arrived)
  const fold = useRef<HTMLDetailsElement>(null)
  const { level, seenLevel } = profit

  useEffect(() => {
    if (arrived && fold.current) {
      setOpen(true)
      return revealWhenSettled(fold.current)
    }
    return undefined
  }, [arrived])

  useEffect(() => {
    if (open && level !== seenLevel) {
      expensesApi.seeCaseProfit(caseId).then(onSeen).catch(() => undefined)
    }
  }, [caseId, open, level, seenLevel, onSeen])

  return (
    <details ref={fold} id={caseProfitAnchor} className="money-fold case-profit" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="money-fold__summary case-profit__headline">
        <Spent profit={profit} spending={spending} />
        <Headline profit={profit} unpaid={spending.unpaid} />
      </summary>
      <div className="stack">
        {children}
        <Income profit={profit} />
        <TradeCosts profit={profit} />
        <Comparison profit={profit} />
        <p className="hint">每個工種看已記支出、待核對的請款和談好的工錢；還沒談好的部分，和報價成本比，取較高的。代墊款、押金不算成本。</p>
      </div>
    </details>
  )
}

function Spent({ profit: { cost, atMost }, spending: { spent, unpaidCost } }: { profit: Profit; spending: Spending }) {
  const scale = Math.max(cost, spent)
  const paid = tapeRatio(spent - unpaidCost, scale) * 100
  const whole = tapeRatio(spent, scale) * 100
  return (
    <span className="case-profit__spent">
      <span className="payment-story__head">
        <span>
          已花
          <Money className="payment-story__received" amount={spent} />
        </span>
        <span className="muted">
          {cost > 0 && `${spentPercent(spent, cost)}%／`}預估成本{atMost && '至少'} <Money amount={cost} />
        </span>
      </span>
      <span className="installment-tape spent-tape" aria-hidden="true">
        <span className="installment-tape__stage installment-tape__stage--billed" style={{ width: `${whole}%`, '--paid': `${whole > 0 ? (paid / whole) * 100 : 0}%` } as CSSProperties} />
      </span>
    </span>
  )
}

function Headline({ profit, unpaid }: { profit: Profit; unpaid: number }) {
  const margin = expectedMargin(profit.revenue, profit.cost, profit.atMost)
  const since = sinceSigning(profit)
  const note = missingCostsText(profit) || overBudgetText(profit) || (since && signingText(since))
  const { level } = profit
  const claimed = profit.trades.reduce((sum, { pendingClaims }) => sum + pendingClaims, 0)
  return (
    <span className="payment-story__now">
      <span className="payment-story__figure">
        <span className="payment-story__label">
          <span className="stage-swatch stage-swatch--billed" aria-hidden="true" />
          還沒付
        </span>{' '}
        {unpaid > 0 ? <Money className="payment-story__amount" amount={unpaid} /> : <span className="muted">{claimed > 0 ? '' : '都付了'}</span>}
        {claimed > 0 && <span className="text-warning">另有 {unbrokenMoney(claimed)} 請款待核對</span>}
      </span>
      <span className="payment-story__figure">
        <span className="payment-story__label">預估毛利</span>{' '}
        {margin ? <strong className={`payment-story__amount${level ? ' text-danger' : ''}`}>{`${margin.atMost ? '最多 ' : ''}${marginFigure(margin)}`}</strong> : <span className="muted">還算不出來</span>}
        {level && <span className="text-danger">{profitLevelText(profit)}</span>}
        {note && <span className="muted">{note}</span>}
      </span>
    </span>
  )
}

function Income({ profit }: { profit: Profit }) {
  const { revenue, changeRevenue, designFeeTotal } = profit
  return (
    <section className="case-profit__section" aria-label="收入">
      <h3 className="case-profit__title">收入（未稅）</h3>
      <dl className="case-profit__figures">
        <Figure label="報價合約" amount={revenue - changeRevenue} />
        {changeRevenue !== 0 && <Figure label="已簽變更單" amount={changeRevenue} />}
        <Figure label="合計" amount={revenue} total />
      </dl>
      {designFeeTotal > 0 && (
        <p className="hint">
          設計費 <Money amount={designFeeTotal} /> 另外算，不在這個毛利裡。
        </p>
      )}
    </section>
  )
}

function Figure({ label, amount, total = false }: { label: string; amount: number; total?: boolean }) {
  return (
    <div className={total ? 'case-profit__total' : undefined}>
      <dt>{label}</dt>
      <dd>
        <Money amount={amount} />
      </dd>
    </div>
  )
}

function TradeCosts({ profit }: { profit: Profit }) {
  const { cost, uncostedDeductions, unknownTrades, atMost } = profit
  return (
    <section className="case-profit__section" aria-label="各工種成本">
      <h3 className="case-profit__title">各工種成本</h3>
      <ul className="case-profit__trades">
        {profitTrades(profit).map((trade) => (
          <TradeCost key={trade.trade} trade={trade} />
        ))}
      </ul>
      <dl className="case-profit__figures">
        <Figure label={atMost ? '合計（已知的）' : '合計'} amount={cost} total />
      </dl>
      {unknownTrades.length > 0 && <p className="hint">還不知道成本的工種，記下談好的工錢或支出就會算進來。</p>}
      {missingMaterialsText(profit) && <p className="hint">記下材料支出或訂料的金額，就會算進來。</p>}
      {uncostedDeductions > 0 && <p className="hint">有 {uncostedDeductions} 項追減找不到原本的成本，省下的成本沒有算進來。</p>}
    </section>
  )
}

function TradeCost({ trade }: { trade: TradeProfit }) {
  const committed = committedText(trade)
  const materials = tradeMaterialsText(trade)
  const byQuote = trade.cost > committedCost(trade)
  return (
    <li className="case-profit__trade">
      <span className="case-profit__trade-line">
        <span>{trade.trade}</span>
        {trade.cost === 0 && trade.unknown ? (
          <span className="badge badge--warning">還不知道成本</span>
        ) : (
          <span>
            {(trade.unknown || trade.materialsMissing) && <span className="muted">至少 </span>}
            <Money amount={trade.cost} />
          </span>
        )}
      </span>
      <span className="muted">{byQuote ? `先用${[quotedCostText(trade), committed].filter(Boolean).join('；目前')}` : [committed, quotedCostText(trade)].filter(Boolean).join('；')}</span>
      {trade.over > 0 && (
        <span className="text-danger">
          {trade.missingCost > 0 ? '比報價還多' : '超出預算'} {unbrokenMoney(trade.over)}
        </span>
      )}
      {trade.below > 0 && <span className="muted">比報價成本少 {unbrokenMoney(trade.below)}{!materials && '；材料如果另外買，還要再扣'}</span>}
      {trade.otherPayees > 0 && <span className="muted">其中 {unbrokenMoney(trade.otherPayees)} 不是付給談好的師傅，另外加上去</span>}
      {materials && <span className="text-warning">材料費還沒記齊：{materials}</span>}
    </li>
  )
}

function Comparison({ profit }: { profit: Profit }) {
  const since = sinceSigning(profit)
  if (!since) {
    const uncosted = profit.signing?.missingCost ?? 0
    return uncosted > 0 ? <p className="hint">簽約的報價有 {uncosted} 項沒填成本，沒辦法和簽約時比。</p> : null
  }
  return (
    <section className="case-profit__section" aria-label="和簽約時比">
      <h3 className="case-profit__title">和簽約時比</h3>
      <SigningSteps since={since} profit={profit.profit} />
    </section>
  )
}

function SigningSteps({ since, profit }: { since: SinceSigning; profit: number }) {
  return (
    <dl className="case-profit__figures">
      <Figure label={`簽約時${quotedMarginName}`} amount={since.signed.amount} />
      {since.changes !== 0 && <Figure label="變更單帶來的毛利" amount={since.changes} />}
      {since.costs !== 0 && <Figure label={since.costs < 0 ? '成本比預估多' : '成本比預估少'} amount={since.costs} />}
      <Figure label="現在預估毛利" amount={profit} total />
    </dl>
  )
}

export default CaseProfit
