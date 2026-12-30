import type { Cabinet, CabinetInput } from '../api/types.ts'
import { blankCabinet, cabinetDetails, cabinetInputOf, cabinetListed, cabinetTitle, isRequested, makingText, sizeMissing, sizeText } from '../lib/cabinets.ts'
import { ownSpecs, type Spec, specsText } from '../lib/sharedSpecs.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import CabinetFields from './CabinetFields.tsx'
import ListItemPanel from './ListItemPanel.tsx'
import SheetRow from './sheet/SheetRow.tsx'

type Props = {
  cabinet: Cabinet
  others: Cabinet[]
  spaces: string[]
  confirmed: boolean
  shared: Spec[]
  rows: RowEditors
  onSave: (input: CabinetInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function startingDraft(cabinet: Cabinet): CabinetInput {
  return isRequested(cabinet) ? { ...blankCabinet(cabinet.space), name: cabinet.name, note: cabinet.note } : cabinetInputOf(cabinet)
}

function CabinetRow({ cabinet, others, spaces, confirmed, shared, rows, onSave, onRemove }: Props) {
  const requested = isRequested(cabinet)
  const note = cabinet.note ? [{ label: '備註', text: cabinet.note }] : []
  const own = [...(requested ? [] : ownSpecs(cabinetDetails(cabinet), shared)), ...note]
  return (
    <SheetRow
      id={cabinet.id}
      rows={rows}
      needsReview={cabinet.needsReview}
      pin={{ kind: 'cabinet', name: cabinetTitle(cabinet) }}
      editor={
        <ListItemPanel
          start={startingDraft(cabinet)}
          what={cabinetTitle(cabinet)}
          spaces={spaces}
          confirmed={confirmed}
          undoable={!requested}
          fields={(draft, onChange) => <CabinetFields value={draft} onChange={onChange} />}
          incomplete={(draft) => !draft.name.trim()}
          missing="請填櫃子名稱"
          problemOf={(draft) => (cabinetListed(others, draft) ? '這個空間已經有同名的櫃子' : '')}
          onDone={() => rows.close(cabinet.id)}
          onSave={onSave}
          onRemove={onRemove}
        />
      }
    >
      <span className="sheet-row__line">
        <span className="sheet-row__title">{cabinet.name}</span>
        {!requested && <span className="sheet-row__aside">{makingText(cabinet)}</span>}
      </span>
      {!requested && <span className={`sheet-row__figures${sizeMissing(cabinet) ? ' text-warning' : ''}`}>{sizeText(cabinet)}</span>}
      {own.length > 0 && <span className="sheet-row__note sheet-row__note--one-line">{specsText(own)}</span>}
      {cabinet.clientNote && <span className="sheet-row__note">業主備註：{cabinet.clientNote}</span>}
      {cabinet.addedByClient && <span className="sheet-row__note">{requested ? '業主想加的，點開填做法和尺寸' : '業主補充的'}</span>}
    </SheetRow>
  )
}

export default CabinetRow
