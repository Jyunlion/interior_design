import type { ReactNode, Ref } from 'react'
import { Link } from 'react-router'
import type { PaymentMilestone } from '../api/types.ts'
import { milestoneSplitAnchor } from '../lib/billingTrigger.ts'
import { agreedBreakdowns } from '../lib/moneyLineState.ts'
import { formatMoney, wholeAmounts } from '../lib/format.ts'
import { splitPresets, type SplitPreset } from '../lib/milestoneSplit.ts'
import Money from './Money.tsx'

type Props = {
  caseId: number
  milestones: PaymentMilestone[]
  note?: string
  isRevision: boolean
  quoteGap?: string
  pendingChange?: { from: number; to: number }
  presetsRef: Ref<HTMLDivElement>
  busy: boolean
  onPreset: (preset: SplitPreset) => void
  children?: ReactNode
}

function QuoteMilestones({ caseId, milestones, note, isRevision, quoteGap, pendingChange, presetsRef, busy, onPreset, children }: Props) {
  const shares = agreedBreakdowns(milestones.map((m) => ({ amount: m.amount, changes: (m.adjustments ?? []).map((a) => a.amount) })))
  return (
    <section className="card stack" aria-labelledby="quote-milestones-title">
      <div className="row">
        <h2 id="quote-milestones-title">付款分期</h2>
        <Link className="button button--secondary button--small" to={`/cases/${caseId}?tab=payments#${milestoneSplitAnchor}`}>
          {milestones.length > 0 ? '到帳務修改' : '到帳務自訂'}
        </Link>
      </div>
      {milestones.length > 0 ? (
        <>
          {note && <p className="notice">{note}</p>}
          {pendingChange && (
            <p className="notice notice--warning" role="status">
              總計改成 {formatMoney(pendingChange.to)} 了。下面還是照 {formatMoney(pendingChange.from)} 排的金額，按「儲存」後各期會一起更新。
            </p>
          )}
          {quoteGap && !pendingChange && <p className="hint">{wholeAmounts(quoteGap)}</p>}
          <ol className="group">
            {milestones.map((milestone, index) => (
              <li key={milestone.id}>
                <div className="group__link">
                  <span className="group__main">
                    <span className="group__title">
                      第 {index + 1} 期 {milestone.name}
                    </span>
                    {shares[index] && <span className="muted">{shares[index]}</span>}
                  </span>
                  <span className="group__aside">
                    <Money amount={milestone.amount} />
                    {pendingChange && <span className="muted">儲存後更新</span>}
                  </span>
                </div>
              </li>
            ))}
          </ol>
          {!pendingChange && (
            <p className="hint">
              {isRevision ? '業主確認這一版後，還沒請款的各期會照比例調整；都請過款就多一期。' : '報價金額改了，各期照比例跟著調整。'}
            </p>
          )}
          {children}
        </>
      ) : (
        <>
          <p className="hint">還沒設分期，點常用分期依報價金額排好。</p>
          <div ref={presetsRef} tabIndex={-1} className="chip-row" role="group" aria-label="常用分期">
            {splitPresets.map((preset) => (
              <button key={preset.key} type="button" className="chip-link" disabled={busy} onClick={() => onPreset(preset)}>
                {preset.label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

export default QuoteMilestones
