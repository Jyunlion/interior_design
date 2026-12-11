import type { AdvanceItem } from '../api/types.ts'
import { formatDate } from '../lib/format.ts'
import Money from './Money.tsx'

function AdvanceItemList({ items }: { items: AdvanceItem[] }) {
  if (items.length === 0) {
    return null
  }
  return (
    <ul className="advance-items" aria-label="代墊明細">
      {items.map((item, index) => (
        <li key={index} className="advance-items__row">
          <span>
            {[item.payee, item.note].filter(Boolean).join(' ')}
            <small className="muted"> {formatDate(item.spentOn)}</small>
          </span>
          <Money amount={item.amount} />
        </li>
      ))}
    </ul>
  )
}

export default AdvanceItemList
