import { currentMarginLabel, missingEstimateLabel, withPercent, type CaseMargins } from '../lib/expenses.ts'
import Money from './Money.tsx'

function CaseMarginRows({ margins }: { margins: CaseMargins }) {
  const { estimate, current, completed } = margins
  return (
    <>
      <div className={completed ? undefined : 'figure-list__total'}>
        <dt>{estimate ? withPercent('預估毛利', estimate) : '預估毛利'}</dt>
        <dd>{estimate ? <Money amount={estimate.amount} /> : <span className="muted">{missingEstimateLabel}</span>}</dd>
      </div>
      <div className={completed ? 'figure-list__total' : 'figure-list__pending'}>
        <dt>{withPercent(currentMarginLabel(completed), current)}</dt>
        <dd>
          <Money amount={current.amount} />
        </dd>
      </div>
    </>
  )
}

export default CaseMarginRows
