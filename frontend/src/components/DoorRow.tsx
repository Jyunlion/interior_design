import type { Door, DoorInput, Doorway } from '../api/types.ts'
import { blankDoor, doorDetails, doorListed, doorNameText, doorSizeMissing, doorSizeText, doorTitle, fittingsMissing, isRequestedDoor, measuredSize, swingMissing, swingText } from '../lib/doors.ts'
import { ownSpecs, type Spec, specsText } from '../lib/sharedSpecs.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import DoorFields from './DoorFields.tsx'
import ListItemPanel from './ListItemPanel.tsx'
import SheetRow from './sheet/SheetRow.tsx'
import '../styles/doors.css'

type Props = {
  door: Door
  others: Door[]
  doorways: Doorway[]
  spaces: string[]
  confirmed: boolean
  shared: Spec[]
  rows: RowEditors
  onSave: (input: DoorInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function startingDraft(door: Door, others: Door[], doorways: Doorway[]): DoorInput {
  return isRequestedDoor(door) ? { ...blankDoor(door.space, undefined, others), ...measuredSize(doorways, door.space, others), place: door.place, note: door.note } : door
}

function DoorRow({ door, others, doorways, spaces, confirmed, shared, rows, onSave, onRemove }: Props) {
  const requested = isRequestedDoor(door)
  const own = requested ? doorDetails(door) : ownSpecs(doorDetails(door), shared)
  const start = startingDraft(door, others, doorways)
  return (
    <SheetRow
      id={door.id}
      rows={rows}
      needsReview={door.needsReview}
      editor={
        <ListItemPanel
          start={start}
          what={doorTitle(start)}
          spaces={spaces}
          confirmed={confirmed}
          undoable={!requested}
          fields={(draft, onChange) => <DoorFields value={draft} doorways={doorways} listed={others} onChange={onChange} />}
          incomplete={(draft) => !draft.kind.trim()}
          missing="請選門種，或寫下門種名稱"
          problemOf={(draft) => (doorListed(others, draft) ? '這個空間已經有一樣的門，請改那一項的樘數' : '')}
          onDone={() => rows.close(door.id)}
          onSave={onSave}
          onRemove={onRemove}
        />
      }
    >
      <span className="sheet-row__line">
        <span className="sheet-row__what">
          <span className="sheet-row__title">{requested ? door.place : doorNameText(door)}</span>
          {!requested && door.place && <> {door.place}</>}
        </span>{' '}
        {!requested && <strong className={`door-size${doorSizeMissing(door) ? ' text-warning' : ''}`}>{doorSizeText(door)}</strong>}
      </span>
      {!requested && <span className={`sheet-row__note${swingMissing(door) ? ' text-warning' : ''}`}>{swingText(door)}</span>}
      {fittingsMissing(door) && <span className="sheet-row__note text-warning">{fittingsMissing(door)}</span>}
      {own.length > 0 && <span className="sheet-row__note">{specsText(own)}</span>}
      {door.clientNote && <span className="sheet-row__note">業主備註：{door.clientNote}</span>}
      {door.addedByClient && <span className="sheet-row__note">{requested ? '業主想加的，點開填門種和開法' : '業主補充的'}</span>}
    </SheetRow>
  )
}

export default DoorRow
