import type { PlanItem } from '../../api/types.ts'
import type { PlanEntry } from '../../lib/planPins.ts'
import { entryLabel, itemDetail } from '../../lib/planPins.ts'
import PlanMark from './PlanMark.tsx'

type Props = { entries: PlanEntry[]; onOpen: (entry: PlanEntry) => void }

export function PlanRowDetail({ item }: { item: PlanItem }) {
  const detail = itemDetail(item)
  return detail ? <span className="muted">{detail}</span> : null
}

function PlanRows({ entries, onOpen }: Props) {
  return (
    <ul className="plan-rows">
      {entries.map((entry) => (
        <li key={entry.pin.id}>
          <button type="button" className="plan-row" onClick={() => onOpen(entry)}>
            <PlanMark kind={entry.pin.kind} number={entry.pin.number} />
            <span className="plan-row__text">
              <span className="plan-row__title">
                <span className="visually-hidden">{entryLabel(entry.pin)} </span>
                {entry.item.title}
              </span>
              <PlanRowDetail item={entry.item} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export default PlanRows
