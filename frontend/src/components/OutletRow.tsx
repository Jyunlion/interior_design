import type { Outlet, OutletInput } from '../api/types.ts'
import { heightText, heightUndecided, outletListed, outletTitle, requestedKind, usualHeight } from '../lib/outlets.ts'
import { outletNoteSpecs } from '../lib/sheetSummaries.ts'
import { ownSpecs, type Spec, specsText } from '../lib/sharedSpecs.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import ListItemPanel from './ListItemPanel.tsx'
import OutletFields from './OutletFields.tsx'
import { OutletSymbol, SymbolLine } from './share/EquipmentSymbols.tsx'
import SheetRow from './sheet/SheetRow.tsx'

type Props = {
  outlet: Outlet
  others: Outlet[]
  spaces: string[]
  confirmed: boolean
  shared: Spec[]
  rows: RowEditors
  onSave: (input: OutletInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function startingDraft(outlet: Outlet): OutletInput {
  return outlet.kind === requestedKind ? { ...outlet, kind: '雙插', heightCm: usualHeight('雙插') } : outlet
}

function OutletRow({ outlet, others, spaces, confirmed, shared, rows, onSave, onRemove }: Props) {
  const requested = outlet.kind === requestedKind
  const own = requested ? outletNoteSpecs(outlet) : ownSpecs(outletNoteSpecs(outlet), shared)
  return (
    <SheetRow
      id={outlet.id}
      rows={rows}
      needsReview={outlet.needsReview}
      pin={{ kind: 'outlet', name: outletTitle(outlet) }}
      editor={
        <ListItemPanel
          start={startingDraft(outlet)}
          what={outletTitle(requested ? startingDraft(outlet) : outlet)}
          spaces={spaces}
          confirmed={confirmed}
          undoable={!requested}
          fields={(draft, onChange) => <OutletFields value={draft} onChange={onChange} />}
          incomplete={(draft) => !draft.kind.trim()}
          missing="請選種類，或寫下種類名稱"
          problemOf={(draft) => (outletListed(others, draft) ? '這個空間已經有同樣用途和高度的一項' : '')}
          onDone={() => rows.close(outlet.id)}
          onSave={onSave}
          onRemove={onRemove}
        />
      }
    >
      <SymbolLine as="span" symbol={<OutletSymbol kind={outlet.kind} />}>
        <span className="sheet-row__line">
          <span className="sheet-row__what">
            <span className="sheet-row__title">{requested ? outlet.purpose : outlet.kind}</span>
            {!requested && outlet.purpose && <> {outlet.purpose}</>}
          </span>{' '}
          {!requested && (
            <span className="sheet-row__numbers">
              <strong>×{outlet.quantity}</strong> <span className={heightUndecided(outlet) ? 'text-warning' : 'muted'}>{outlet.heightCm === null && !heightUndecided(outlet) ? '' : heightText(outlet.heightCm)}</span>
            </span>
          )}
        </span>
        {own.length > 0 && <span className="sheet-row__note">{specsText(own)}</span>}
        {outlet.clientNote && <span className="sheet-row__note">業主備註：{outlet.clientNote}</span>}
        {outlet.addedByClient && <span className="sheet-row__note">{requested ? '業主想加的，點開填種類和高度' : '業主補充的'}</span>}
      </SymbolLine>
    </SheetRow>
  )
}

export default OutletRow
