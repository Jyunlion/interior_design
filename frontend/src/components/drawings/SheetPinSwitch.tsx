import type { PlanPin, PlanPinKind } from '../../api/types.ts'
import { needsKinds } from '../../lib/sheetPins.ts'
import PlanLayers from '../plan/PlanLayers.tsx'

type Props = { marks: PlanPin[]; on: boolean; hidden: PlanPinKind[]; unchecked: boolean; onSwitch: (on: boolean) => void; onToggle: (kind: PlanPinKind) => void }

function SheetPinSwitch({ marks, on, hidden, unchecked, onSwitch, onToggle }: Props) {
  if (marks.length === 0) {
    return null
  }
  return (
    <div className="sheet-pins">
      <div className="sheet-pins__row">
        <button type="button" className={`chip-link${on ? ' chip-link--active' : ''}`} aria-pressed={on} onClick={() => onSwitch(!on)}>
          圖釘 {marks.length}
        </button>
        {on && needsKinds(marks) && <PlanLayers marks={marks} hidden={hidden} onToggle={onToggle} />}
      </div>
      {unchecked && <p className="muted">換了新版，圖釘位置還沒核對。</p>}
    </div>
  )
}

export default SheetPinSwitch
