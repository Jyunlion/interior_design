import type { ShareInstallments, ShareMoneyLine } from '../../api/types.ts'
import { todayInTaipei, unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { agreedBreakdown, agreedLine, agreedShares, estimateNote, expectedLabel, hasEstimate, installmentSummary, lineState, periodLabel } from '../../lib/moneyLineState.ts'
import Money from '../Money.tsx'
import ShareFold from './ShareFold.tsx'

function plannedTiming(line: ShareMoneyLine, today: string): string {
  return line.retention ? '保固期滿後請款' : expectedLabel(line.expected, today)
}

function LineStatus({ line, planned, today }: { line: ShareMoneyLine; planned: boolean; today: string }) {
  if (planned) {
    const timing = plannedTiming(line, today)
    return timing ? <span className="muted money-card__wait">{timing}</span> : null
  }
  const state = lineState(line, today)
  return (
    <span className="money-card__status">
      <span className={`badge badge--${state.badge}`}>{state.label}</span>
      {state.detail && <span className={line.status === 'pending' ? 'muted money-card__wait' : 'muted'}>{wholeAmounts(state.detail)}</span>}
    </span>
  )
}

type InstallmentScheduleProps = { plan: ShareInstallments; title?: string; today?: string }

function InstallmentList({ plan, today }: { plan: ShareInstallments; today: string }) {
  const agreed = plan.lines.map(agreedLine)
  const shares = agreedShares(agreed)
  return (
    <>
      {hasEstimate(plan.lines) && <p className="hint">{estimateNote}</p>}
      <ol className="group">
        {plan.lines.map((line, index) => {
          const current = index === plan.current
          const breakdown = wholeAmounts(agreedBreakdown(agreed[index], shares[index]))
          return (
            <li key={`${line.name}-${index}`} className={current ? 'installments__current' : undefined} aria-current={current ? 'step' : undefined}>
              <div className="group__link">
                <span className="group__main">
                  {periodLabel(line.name, index) && <span className="muted installments__no">{periodLabel(line.name, index)}</span>}
                  <span className="group__title">
                    {line.name}
                    {current && <span className="badge badge--requested installments__this">本期</span>}
                  </span>
                  <LineStatus line={line} planned={plan.planned} today={today} />
                  {breakdown !== shares[index] && <span className="muted">{breakdown}</span>}
                </span>
                <span className="group__aside">
                  <Money amount={line.amount} />
                  {shares[index] && <span className="muted">{shares[index]}</span>}
                </span>
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}

function InstallmentSchedule({ plan, title = '付款分期', today = todayInTaipei() }: InstallmentScheduleProps) {
  if (plan.current !== undefined) {
    return (
      <ShareFold id="installments-title" title={title} meta={`共 ${plan.lines.length} 期`} className="installments">
        {(plan.designCredit ?? 0) > 0 && <p className="hint">工程合約總額已先扣掉設計費 {unbrokenMoney(plan.designCredit ?? 0)}，這裡的金額都是扣完後的。</p>}
        <InstallmentList plan={plan} today={today} />
      </ShareFold>
    )
  }
  return (
    <section className="card stack installments" aria-labelledby="installments-title">
      <h2 id="installments-title">{title}</h2>
      {plan.planned && (
        <>
          <p className="hint">每期請款時會另外傳請款連結給您。</p>
          <p className="muted">金額會隨報價調整，以確認後為準。</p>
        </>
      )}
      <p className="installments__summary">{wholeAmounts(installmentSummary(plan))}</p>
      {plan.quoteGap && <p className="hint">{wholeAmounts(plan.quoteGap)}</p>}
      <InstallmentList plan={plan} today={today} />
    </section>
  )
}

export default InstallmentSchedule
