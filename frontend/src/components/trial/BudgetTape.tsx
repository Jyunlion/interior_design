import type { CSSProperties } from 'react'
import { inWanText, shownLabels, tapePercent, tapeScale } from '../../lib/budgetTape.ts'
import { formatMoney } from '../../lib/format.ts'

type Props = { original: number; target: number; now: number }

function BudgetTape({ original, target, now }: Props) {
  const scale = tapeScale(original, target, now)
  const at = (amount: number) => `${tapePercent(scale, amount)}%`
  const minor = (scale.step * 100) / (scale.to - scale.from) / 10
  const style = {
    '--now': at(now),
    '--target': at(target),
    '--original': at(original),
    '--minor': `${minor}%`,
    '--first': at(scale.labels[0] ?? scale.from),
  } as CSSProperties
  return (
    <div className="budget-tape" style={style} role="img" aria-label={`原本 ${formatMoney(original)}，現在 ${formatMoney(now)}，業主最多 ${formatMoney(target)}`}>
      <span className="budget-tape__original" />
      <span className="budget-tape__blade">
        <span className="budget-tape__ticks" />
        {shownLabels(scale, target).map((amount) => (
          <span key={amount} className="budget-tape__label" style={{ left: at(amount) }}>
            {inWanText(amount)}
          </span>
        ))}
        <span className="budget-tape__over" />
      </span>
      <span className="budget-tape__hook" />
      <span className="budget-tape__target">
        <span>{inWanText(target)}</span>
      </span>
    </div>
  )
}

export default BudgetTape
