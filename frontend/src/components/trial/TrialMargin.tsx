import { signedAmount } from '../../lib/budgetGap.ts'
import { uncostedItemsText } from '../../lib/caseProfit.ts'
import { expectedMargin, marginTitle, quotedMarginName } from '../../lib/expenses.ts'
import type { DraftMargin } from '../../lib/items.ts'
import type { TrialResult } from '../../lib/quoteTrial.ts'
import Money from '../Money.tsx'

const marginOf = ({ revenue, cost, missingCost }: DraftMargin) => expectedMargin(revenue, cost, missingCost > 0)

function TrialMargin({ margin, onHide }: { margin: TrialResult['margin']; onHide: () => void }) {
  const [before, after] = [marginOf(margin.before), marginOf(margin.after)]
  const missing = uncostedItemsText(margin.after.missingCost, margin.after.missingTrades)
  return (
    <div className="trial-margin" role="group" aria-label={quotedMarginName}>
      <p>
        {after ? (
          <>
            <strong>
              {marginTitle(quotedMarginName, after)} <Money amount={after.amount} />
            </strong>
            {before && (
              <span>
                原本 {before.percent !== null && `${before.percent}%`}，{signedAmount(after.amount - before.amount)}
              </span>
            )}
          </>
        ) : (
          <span>項目沒填成本，算不出毛利</span>
        )}
        {after && missing && <span className="text-warning">{missing}</span>}
      </p>
      <button type="button" className="button button--quiet button--small" onClick={onHide}>
        收起毛利
      </button>
    </div>
  )
}

export default TrialMargin
