import type { SelectionDecision } from '../../api/types.ts'
import { formatDay } from '../../lib/schedule.ts'
import { leadTimeChoices } from '../../lib/selectionDecisions.ts'
import '../../styles/selection-decisions.css'

type Props = { decision: SelectionDecision; picked?: number; disabled?: boolean; onPick: (days: number) => void }

function LeadTimePicks({ decision, picked, disabled, onPick }: Props) {
  return (
    <div className="stack decide-by__lead">
      <span>
        {decision.trade} {formatDay(decision.crewStartsOn ?? '')}進場，訂了多久會到？
      </span>
      <div className="chip-row" role="group" aria-label="交期快選">
        {leadTimeChoices.map(({ days, label }) => (
          <button key={days} type="button" className={`chip-link${picked === days ? ' chip-link--active' : ''}`} aria-pressed={picked === days} disabled={disabled} onClick={() => onPick(days)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default LeadTimePicks
