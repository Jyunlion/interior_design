import type { CashFlowMode } from '../../lib/cashFlow.ts'
import type { TrialEntry, TrialResult } from '../../lib/cashTrial.ts'
import CashItemRow from './CashItemRow.tsx'
import { formatDay } from '../../lib/dateText.ts'

type Props = { on: string; result: TrialResult; mode: CashFlowMode; onOpen: (entry: TrialEntry) => void; onAdd: () => void }

function TrialDay({ on, result: { flow, entries }, mode, onOpen, onAdd }: Props) {
  const items = flow.weeks.flatMap((week) => week.items).filter((item) => item.on === on && (mode === 'all' || !item.estimated))
  return (
    <section className="trial-day" aria-label={`${formatDay(on)}的收付`}>
      <ul className="group">
        {items.map((item) => (
          <CashItemRow key={entries.get(item)?.key} item={item} entry={entries.get(item)} onOpen={onOpen} />
        ))}
        <li>
          <button type="button" className="group__link trial-day__add" onClick={onAdd}>
            ＋ {formatDay(on)}加一筆
          </button>
        </li>
      </ul>
    </section>
  )
}

export default TrialDay
