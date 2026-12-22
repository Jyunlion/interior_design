import { useState } from 'react'
import { todayInTaipei } from '../../lib/format.ts'
import { sharedDecideDay } from '../../lib/selectionDecisions.ts'
import type { SelectionGroup } from '../../lib/selections.ts'
import '../../styles/selection-decisions.css'

type Props = { groups: SelectionGroup[]; onSet: (day: string) => Promise<boolean> }

function UndatedSelections({ groups, onSet }: Props) {
  const today = todayInTaipei()
  const [picked, setPicked] = useState('')
  const [saving, setSaving] = useState(false)
  const day = picked || sharedDecideDay(groups, today)

  if (groups.length === 0) {
    return null
  }

  async function save() {
    setSaving(true)
    await onSet(day)
    setSaving(false)
  }

  return (
    <div className="notice notice--warning stack" role="group" aria-label="還沒訂決定期限">
      <p className="decide-by">
        <strong>{groups.length} 項沒寫哪天前要決定：</strong>
        {groups.map((group) => group.title).join('、')}
      </p>
      <div className="decide-by__together">
        <input className="input" type="date" min={today} aria-label="這幾項的決定期限" value={day} onChange={(event) => setPicked(event.target.value)} />
        <button type="button" className="button button--secondary" disabled={saving || day < today} onClick={() => void save()}>
          {groups.length > 1 ? `${groups.length} 項都訂這天` : '訂這天'}
        </button>
      </div>
    </div>
  )
}

export default UndatedSelections
