import type { Aircon, AirconArea, AirconInput } from '../api/types.ts'
import { airconDetails, airconLinesText, airconListed, airconNameText, airconTitle, blankAircon, coolingText, linesMissing } from '../lib/aircons.ts'
import { isRequestedAircon } from '../lib/airconUnits.ts'
import { ownSpecs, type Spec, specsText } from '../lib/sharedSpecs.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import AirconFields from './AirconFields.tsx'
import ListItemPanel from './ListItemPanel.tsx'
import SheetRow from './sheet/SheetRow.tsx'
import '../styles/aircons.css'

type Props = {
  aircon: Aircon
  others: Aircon[]
  areas: AirconArea[]
  spaces: string[]
  confirmed: boolean
  shared: Spec[]
  rows: RowEditors
  onSave: (input: AirconInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function AirconRow({ aircon, others, areas, spaces, confirmed, shared, rows, onSave, onRemove }: Props) {
  const requested = isRequestedAircon(aircon)
  const own = requested ? airconDetails(aircon) : ownSpecs(airconDetails(aircon), shared)
  const start = requested ? { ...blankAircon(aircon.space, others), note: aircon.place } : aircon
  return (
    <SheetRow
      id={aircon.id}
      rows={rows}
      needsReview={aircon.needsReview}
      editor={
        <ListItemPanel
          start={start}
          what={airconTitle(start)}
          spaces={spaces}
          confirmed={confirmed}
          undoable={!requested}
          fields={(draft, onChange) => <AirconFields value={draft} areas={areas} onChange={onChange} />}
          incomplete={(draft) => !draft.kind.trim()}
          missing="請選種類，或寫下種類名稱"
          problemOf={(draft) => (airconListed(others, draft) ? '這個空間的同一個位置已經有一台，請換個位置' : '')}
          onDone={() => rows.close(aircon.id)}
          onSave={onSave}
          onRemove={onRemove}
        />
      }
    >
      <span className="sheet-row__line">
        <span className="sheet-row__what">
          <span className="sheet-row__title">{requested ? aircon.place : airconNameText(aircon)}</span>
          {!requested && (aircon.place ? <> {aircon.place}</> : <span className="text-warning"> 室內機位置未定</span>)}
        </span>{' '}
        {!requested && <strong className={`aircon-size${aircon.coolingW === null ? ' text-warning' : ''}`}>{coolingText(aircon.coolingW)}</strong>}
      </span>
      {!requested && <span className={`sheet-row__note${linesMissing(aircon) ? ' text-warning' : ''}`}>{airconLinesText(aircon)}</span>}
      {own.length > 0 && <span className="sheet-row__note">{specsText(own)}</span>}
      {aircon.clientNote && <span className="sheet-row__note">業主備註：{aircon.clientNote}</span>}
      {aircon.addedByClient && <span className="sheet-row__note">{requested ? '業主想加的，點開填種類和位置' : '業主補充的'}</span>}
    </SheetRow>
  )
}

export default AirconRow
