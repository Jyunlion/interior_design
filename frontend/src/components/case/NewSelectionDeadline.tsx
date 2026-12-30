import type { SelectionDeadline, SelectionDecision } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { asksForLeadTime, suggestedDecideDay, whyNoDecideDay } from '../../lib/selectionDecisions.ts'
import LeadTimePicks from './LeadTimePicks.tsx'
import '../../styles/selection-decisions.css'
import { formatDay } from '../../lib/dateText.ts'

type Props = { known: SelectionDecision | null; value: SelectionDeadline; onChange: (value: SelectionDeadline) => void }

function dayText({ by, placement }: SelectionDecision, today: string): string {
  return by < today ? `照${placement ? '擺場日' : '進場日'}算，${formatDay(by)}前就該決定了` : `請業主 ${formatDay(by)}前決定`
}

function NewSelectionDeadline({ known, value, onChange }: Props) {
  const today = todayInTaipei()
  const { decideBy, leadDays } = value

  if (decideBy !== undefined) {
    return (
      <div className="stack">
        <label className="field">
          <span>決定期限（選填）</span>
          <input className="input" type="date" min={today} value={decideBy} onChange={(event) => onChange({ leadDays, decideBy: event.target.value })} />
        </label>
        <button type="button" className="button button--quiet button--small decide-by__edit" onClick={() => onChange({ leadDays })}>
          {known?.ruleDay ? `照排程算（${formatDay(known.ruleDay)}）` : '不設期限'}
        </button>
      </div>
    )
  }
  const asksLeadTime = known !== null && asksForLeadTime(known, leadDays)
  return (
    <div className="stack decide-by-new" role="group" aria-label="決定期限">
      <div className="row decide-by">
        <span>
          決定期限（選填）
          {known && (
            <span className={known.by ? 'decide-by__change decide-by__change--set' : 'decide-by__change'} role="status">
              {known.by ? dayText(known, today) : !asksLeadTime && whyNoDecideDay(known)}
            </span>
          )}
        </span>
        <button type="button" className="button button--quiet button--small decide-by__edit" onClick={() => onChange({ leadDays, decideBy: suggestedDecideDay(known, today) })}>
          {known?.by ? '改日期' : '選日期'}
        </button>
      </div>
      {asksLeadTime && known && <LeadTimePicks decision={known} picked={leadDays} onPick={(days) => onChange({ leadDays: days === leadDays ? undefined : days })} />}
    </div>
  )
}

export default NewSelectionDeadline
