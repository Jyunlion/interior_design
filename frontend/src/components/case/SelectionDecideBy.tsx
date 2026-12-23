import { useRef, useState } from 'react'
import type { SelectionDecision } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { formatDay } from '../../lib/schedule.ts'
import { missesOnlyLeadTime, suggestedDecideDay, whyNoDecideDay } from '../../lib/selectionDecisions.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import LeadTimePicks from './LeadTimePicks.tsx'
import '../../styles/selection-decisions.css'

type Props = { title: string; decision: SelectionDecision; onSave: (day: string | null, leadDays?: number) => Promise<boolean> }

function SelectionDecideBy({ title, decision, onSave }: Props) {
  const today = todayInTaipei()
  const [picked, setPicked] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const { by, ruleDay, source } = decision

  async function save(day: string | null, leadDays?: number) {
    setSaving(true)
    const saved = await onSave(day, leadDays)
    if (saved) {
      setPicked(null)
    }
    setSaving(false)
    return saved
  }

  useUnsavedEdit({ dirty: picked !== null && picked !== by, what: `${title}的決定期限`, save: async () => picked !== null && picked >= today && save(picked), element: panel })

  if (picked === null) {
    return (
      <div className="row decide-by">
        <span className={by ? undefined : 'muted'}>{by ? `請業主 ${formatDay(by)}前決定` : `沒有決定期限（${whyNoDecideDay(decision)}）`}</span>
        <button type="button" className="button button--quiet button--small decide-by__edit" aria-label={`${by ? '改期限' : '訂期限'}：${title}`} onClick={() => setPicked(by >= today ? by : suggestedDecideDay(decision, today))}>
          {by ? '改期限' : '訂期限'}
        </button>
      </div>
    )
  }
  return (
    <div ref={panel} className="stack" role="group" aria-label={`決定期限：${title}`}>
      {missesOnlyLeadTime(decision) && <LeadTimePicks decision={decision} disabled={saving} onPick={(days) => void save(null, days)} />}
      <label className="field">
        <span>{missesOnlyLeadTime(decision) ? '或直接選哪天前決定' : '請業主在哪天前決定'}</span>
        <input className="input" type="date" min={today} value={picked} onChange={(event) => setPicked(event.target.value)} />
      </label>
      {(by || source !== 'rule') && (
        <div className="button-row">
          {source !== 'rule' && (
            <button type="button" className="button button--quiet button--small" disabled={saving} onClick={() => void save(null)}>
              照排程算{ruleDay && `（${formatDay(ruleDay)}）`}
            </button>
          )}
          {by && (
            <button type="button" className="button button--quiet button--small" disabled={saving} onClick={() => void save('')}>
              不要期限
            </button>
          )}
        </div>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={saving} onClick={() => setPicked(null)}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={saving || picked < today} onClick={() => void save(picked)}>
          存期限
        </button>
      </div>
    </div>
  )
}

export default SelectionDecideBy
