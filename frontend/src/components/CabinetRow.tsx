import type { Cabinet, CabinetInput } from '../api/types.ts'
import { blankCabinet, cabinetInputOf, cabinetListed, cabinetTitle, isRequested } from '../lib/cabinets.ts'
import CabinetFields from './CabinetFields.tsx'
import CabinetSpec from './CabinetSpec.tsx'
import ListItemPanel from './ListItemPanel.tsx'

type Props = {
  cabinet: Cabinet
  others: Cabinet[]
  spaces: string[]
  confirmed: boolean
  open: boolean
  onToggle: () => void
  onSave: (input: CabinetInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function startingDraft(cabinet: Cabinet): CabinetInput {
  return isRequested(cabinet) ? { ...blankCabinet(cabinet.space), name: cabinet.name, note: cabinet.note } : cabinetInputOf(cabinet)
}

function CabinetRow({ cabinet, others, spaces, confirmed, open, onToggle, onSave, onRemove }: Props) {
  const requested = isRequested(cabinet)
  return (
    <li id={`item-${cabinet.id}`} className={`need${cabinet.needsReview ? ' need--review' : ''}`}>
      <button type="button" className="cabinet-row" aria-expanded={open} onClick={onToggle}>
        <CabinetSpec cabinet={cabinet} />
        {cabinet.note && <span className="muted">備註：{cabinet.note}</span>}
        {cabinet.clientNote && <span className="muted">業主備註：{cabinet.clientNote}</span>}
        {cabinet.addedByClient && <span className="muted">{requested ? '業主想加的，點開填做法和尺寸' : '業主補充的'}</span>}
        {cabinet.needsReview && <span className="text-warning">還沒看過</span>}
      </button>
      {open && (
        <ListItemPanel
          start={startingDraft(cabinet)}
          what={cabinetTitle(cabinet)}
          spaces={spaces}
          confirmed={confirmed}
          fields={(draft, onChange) => <CabinetFields value={draft} onChange={onChange} />}
          incomplete={(draft) => !draft.name.trim()}
          problemOf={(draft) => (cabinetListed(others, draft) ? '這個空間已經有同名的櫃子' : '')}
          onDone={onToggle}
          onSave={onSave}
          onRemove={onRemove}
        />
      )}
    </li>
  )
}

export default CabinetRow
