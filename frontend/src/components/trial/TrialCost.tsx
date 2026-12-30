import { formatAmount, parseMoney } from '../../lib/format.ts'
import type { DraftItem } from '../../lib/items.ts'
import { changedCost, costAtSameRate, priceMoved, type TrialChange } from '../../lib/quoteTrial.ts'
import MoneyField from '../MoneyField.tsx'

type Props = { name: string; item: DraftItem; change: TrialChange; invalid: boolean; onChange: (patch: Partial<TrialChange>) => void }

function TrialCost({ name, item, change, invalid, onChange }: Props) {
  const original = parseMoney(item.unitCost ?? '') ?? 0
  const moved = priceMoved(item, change)
  const estimate = costAtSameRate(item, parseMoney(change.unitPrice) ?? 0)
  const asking = moved && original > 0 && !change.cost
  const unknown = change.cost === 'unknown' || (original === 0 && !change.cost)
  return (
    <div className="trial-cost no-print" role="group" aria-label={`${name}的成本`}>
      <MoneyField
        label={`${asking ? '單價改了，成本單價呢？' : '成本單價'}（${original > 0 ? `原本 ${formatAmount(original)}` : '原本沒填'}）`}
        value={changedCost(item, change)}
        aria-invalid={invalid || undefined}
        onChange={(unitCost) => onChange({ unitCost, cost: unitCost.trim() ? 'typed' : undefined })}
      />
      {moved && (
        <div className="chip-row">
          {estimate !== null && (
            <button type="button" className={change.cost === 'same-rate' ? 'chip-link chip-link--active' : 'chip-link'} aria-pressed={change.cost === 'same-rate'} onClick={() => onChange({ cost: 'same-rate' })}>
              照原本毛利率估
            </button>
          )}
          <button type="button" className={unknown ? 'chip-link chip-link--active' : 'chip-link'} aria-pressed={unknown} onClick={() => onChange({ cost: 'unknown' })}>
            還不知道
          </button>
        </div>
      )}
    </div>
  )
}

export default TrialCost
