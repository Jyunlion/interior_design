import { uncostedItemsText } from '../../lib/caseProfit.ts'
import { marginTitle, quotedMarginName, type ExpectedMargin } from '../../lib/expenses.ts'
import { knownMarginText, lowestPercent } from '../../lib/knownMargin.ts'
import { useTargetMargin } from '../../lib/targetMargin.ts'
import { profitMoveText, type TrialMarginFigures } from '../../lib/trialMargin.ts'
import Money from '../Money.tsx'

const percentText = ({ atMost, percent }: ExpectedMargin) => `${atMost ? '最多' : ''} ${percent}%`

function TrialMargin({ margin: { before, after, assumed, costsAwaited, move } }: { margin: TrialMarginFigures }) {
  const target = useTargetMargin()
  const shown = costsAwaited > 0 && assumed.margin ? assumed : after
  const { margin, missingCost, missingTrades } = shown
  const awaited = shown === assumed && shown !== after
  const looksHigher = missingCost > 0 && (margin?.percent ?? 0) > (before.margin?.percent ?? Infinity)
  const sameCost = awaited || move.assumesCost ? '成本沒變的話' : ''
  const moved = profitMoveText(move)
  return (
    <div className="trial-margin" role="group" aria-label={quotedMarginName}>
      {margin ? (
        <p>
          <strong>
            {awaited && `${sameCost}，`}
            {marginTitle(quotedMarginName, margin)} <Money amount={margin.amount} />
          </strong>
          <span>{[before.margin && `原本${percentText(before.margin)}`, moved && `${awaited ? '' : sameCost}${moved}`].filter(Boolean).join('，')}</span>
        </p>
      ) : (
        <p>{missingCost > 0 ? '項目都還沒有成本，算不出毛利' : '算不出毛利'}</p>
      )}
      <p role="status">
        {lowestPercent(shown) < target && <strong className="trial-margin__low">低於目標 {target}%</strong>}
        {awaited && (
          <span className="text-warning">
            {costsAwaited} 項的新成本還不知道{after.margin && `，放進報價後會先寫${percentText(after.margin)}`}
          </span>
        )}
        {margin && !awaited && missingCost > 0 && (
          <span className="text-warning">
            {uncostedItemsText(missingCost, missingTrades)}
            {looksHigher && '，比例變高不算多賺'}
          </span>
        )}
        {!awaited && <span>{knownMarginText(shown)}</span>}
      </p>
    </div>
  )
}

export default TrialMargin
