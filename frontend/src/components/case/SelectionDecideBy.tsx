import { useState } from 'react'
import type { SelectionDecision } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { formatDay } from '../../lib/schedule.ts'
import { whyNoDecideDay } from '../../lib/selectionDecisions.ts'
import '../../styles/selection-decisions.css'

type Props = { title: string; decision: SelectionDecision; onSave: (day: string | null) => Promise<boolean> }

function SelectionDecideBy({ title, decision, onSave }: Props) {
  const today = todayInTaipei()
  const [picked, setPicked] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const { by, ruleDay, source } = decision

  async function save(day: string | null) {
    setSaving(true)
    if (await onSave(day)) {
      setPicked(null)
    }
    setSaving(false)
  }

  if (picked === null) {
    return (
      <div className="row decide-by">
        <span className={by ? undefined : 'muted'}>{by ? `請業主 ${formatDay(by)}前決定` : `沒有決定期限（${whyNoDecideDay(decision)}）`}</span>
        <button type="button" className="button button--quiet button--small decide-by__edit" aria-label={`${by ? '改期限' : '訂期限'}：${title}`} onClick={() => setPicked(by < today ? today : by)}>
          {by ? '改期限' : '訂期限'}
        </button>
      </div>
    )
  }
  return (
    <div className="stack" role="group" aria-label={`決定期限：${title}`}>
      <label className="field">
        <span>請業主在哪天前決定</span>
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
