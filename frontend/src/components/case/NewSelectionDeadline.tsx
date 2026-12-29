import { useEffect, useState } from 'react'
import type { SelectionDeadline, SelectionDecision, SelectionInput } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { missesOnlyLeadTime, suggestedDecideDay, whyNoDecideDay } from '../../lib/selectionDecisions.ts'
import LeadTimePicks from './LeadTimePicks.tsx'
import '../../styles/selection-decisions.css'
import { selectionsApi } from '../../api/selections.ts'
import { formatDay } from '../../lib/dateText.ts'

const typingPauseMs = 300

type Props = { caseId: number; planned: Pick<SelectionInput, 'location' | 'item' | 'spec' | 'trade'>; value: SelectionDeadline; onChange: (value: SelectionDeadline) => void }

function dayText({ by, placement }: SelectionDecision, today: string): string {
  return by < today ? `照${placement ? '擺場日' : '進場日'}算，${formatDay(by)}前就該決定了` : `請業主 ${formatDay(by)}前決定`
}

function NewSelectionDeadline({ caseId, planned: { location, item, spec, trade }, value, onChange }: Props) {
  const today = todayInTaipei()
  const [decision, setDecision] = useState<SelectionDecision | null>(null)
  const { decideBy, leadDays } = value
  const named = item.trim() !== ''

  useEffect(() => {
    if (!named) {
      return
    }
    let active = true
    const timer = window.setTimeout(() => {
      selectionsApi
        .previewSelectionDecision(caseId, { location, item, spec, trade }, leadDays)
        .then((found) => active && setDecision(typeof found?.by === 'string' ? found : null))
        .catch(() => active && setDecision(null))
    }, typingPauseMs)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [caseId, named, location, item, spec, trade, leadDays])

  const known = named ? decision : null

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
  const asksLeadTime = known !== null && (leadDays !== undefined || missesOnlyLeadTime(known)) && Boolean(known.crewStartsOn)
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
