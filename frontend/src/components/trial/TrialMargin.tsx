import { signedAmount } from '../../lib/budgetGap.ts'
import { tradeName } from '../../lib/caseProfit.ts'
import { expectedMargin, marginTitle, quotedMarginName } from '../../lib/expenses.ts'
import type { KnownMargin } from '../../lib/knownMargin.ts'
import type { TrialResult } from '../../lib/quoteTrial.ts'
import { useTargetMargin } from '../../lib/targetMargin.ts'
import Money from '../Money.tsx'

const marginOf = ({ revenue, cost }: KnownMargin) => (cost > 0 ? expectedMargin(revenue, cost, false) : null)

function TrialMargin({ margin }: { margin: TrialResult['margin'] }) {
  const target = useTargetMargin()
  const [before, after] = [marginOf(margin.before), marginOf(margin.after)]
  const { missingCost, missingTrades } = margin.after
  const moved = after && before && missingCost === 0 && margin.before.missingCost === 0 ? after.amount - before.amount : 0
  return (
    <div className="trial-margin" role="group" aria-label={quotedMarginName}>
      {after ? (
        <p>
          <strong>
            {marginTitle(quotedMarginName, after)} <Money amount={after.amount} />
          </strong>
          {before && before.percent !== null && (
            <span>
              原本 {before.percent}%{moved !== 0 && `，${signedAmount(moved)}`}
            </span>
          )}
        </p>
      ) : (
        <p>{missingCost > 0 ? '項目都還沒有成本，算不出毛利' : '算不出毛利'}</p>
      )}
      <p role="status">
        {after && after.percent !== null && after.percent < target && <strong className="trial-margin__low">低於目標 {target}%</strong>}
        {after && missingCost > 0 && (
          <span className="text-warning">
            {missingCost} 項沒有成本，沒算進去：{[...new Set(missingTrades.map(tradeName))].join('、')}
          </span>
        )}
      </p>
    </div>
  )
}

export default TrialMargin
