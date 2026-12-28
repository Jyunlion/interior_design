import { Link } from 'react-router'
import { bareAmount } from '../../lib/cashBalance.ts'
import type { TrialChange, TrialResult } from '../../lib/cashTrial.ts'
import { halfYearPath } from '../../lib/halfYear.ts'
import { assumptionText, laterText, planText, type NextCase } from '../../lib/nextCase.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import PlanBasis from './PlanBasis.tsx'
import YearEffect from './YearEffect.tsx'

type Props = {
  change: TrialChange
  plan: NextCase
  result: TrialResult
  waiting: boolean
  failed: boolean
  onRetry: () => void
  onChange: (change: TrialChange) => void
  onEdit: () => void
  onRemove: (change: TrialChange, label: string) => void
}

function NextCaseCard({ change, plan, result: { flow, nextCase }, waiting, failed, onRetry, onChange, onEdit, onRemove }: Props) {
  const total = (direction: 'in' | 'out') => (nextCase?.items ?? []).filter((item) => item.direction === direction && item.on <= flow.until).reduce((sum, { amount }) => sum + amount, 0)
  const later = nextCase ? laterText(nextCase.items, flow.until) : ''
  return (
    <section className={`next-case${plan.on ? '' : ' next-case--off'}`} aria-label={`再接的案子：${plan.name}`}>
      <label className="next-case__switch">
        <input type="checkbox" role="switch" checked={plan.on} onChange={() => onChange({ ...change, nextCase: { ...plan, on: !plan.on } })} aria-label={`把「${plan.name}」算進來`} />
        <span className="next-case__name">
          <strong>{plan.name}</strong>
          <span className="muted">{plan.on ? '算進來' : '先不算'}</span>
        </span>
      </label>
      <p>{planText(plan)}</p>
      <p>{assumptionText(plan)}</p>
      <PlanBasis lines={plan.basis} />
      {waiting && !failed && <p role="status">正在讀半年的收付…</p>}
      {waiting && failed && <LoadRetryNotice text="半年的收付沒載入，這一案還沒算進圖裡。" onRetry={onRetry} />}
      {nextCase && plan.on && (
        <p className="next-case__sums">
          <span>
            半年內收 <strong className="cash-in">{bareAmount(total('in'))}</strong>
          </span>
          <span>
            付 <strong>{bareAmount(total('out'))}</strong>
          </span>
          {later && <span className="muted">{later}</span>}
        </p>
      )}
      {plan.on && <YearEffect plan={plan} />}
      <div className="next-case__actions">
        <Link to={halfYearPath()} state={{ back: '/money/cash-flow' }}>那幾個月會不會太滿 ›</Link>
        <button type="button" className="button button--quiet button--small" aria-label={`改「${plan.name}」的試算`} onClick={onEdit}>
          改
        </button>
        <button type="button" className="button button--quiet button--small" aria-label={`拿掉 ${plan.name}`} onClick={() => onRemove(change, plan.name)}>
          拿掉
        </button>
      </div>
    </section>
  )
}

export default NextCaseCard
