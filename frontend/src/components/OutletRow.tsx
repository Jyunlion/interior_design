import type { Outlet, OutletInput } from '../api/types.ts'
import { heightText, outletListed, outletTitle, requestedKind, usualHeight } from '../lib/outlets.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import ListItemPanel from './ListItemPanel.tsx'
import OutletFields from './OutletFields.tsx'
import PlanSpotLink from './plan/PlanSpotLink.tsx'
import RowEditor from './RowEditor.tsx'

type Props = {
  outlet: Outlet
  others: Outlet[]
  spaces: string[]
  confirmed: boolean
  rows: RowEditors
  onSave: (input: OutletInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function startingDraft(outlet: Outlet): OutletInput {
  return outlet.kind === requestedKind ? { ...outlet, kind: '雙插', heightCm: usualHeight('雙插') } : outlet
}

function OutletRow({ outlet, others, spaces, confirmed, rows, onSave, onRemove }: Props) {
  const requested = outlet.kind === requestedKind
  return (
    <li id={`item-${outlet.id}`} className={`need${outlet.needsReview ? ' need--review' : ''}`}>
      <div className="plan-spot-row">
        <button type="button" className="outlet-row" aria-expanded={rows.isOpen(outlet.id)} onClick={() => rows.toggle(outlet.id)}>
          <span className="outlet-row__what">
            <span className="need__text">{requested ? outlet.purpose : outlet.kind}</span>
            {!requested && outlet.purpose && <span>{outlet.purpose}</span>}
            {outlet.note && <span className="muted">備註：{outlet.note}</span>}
            {outlet.clientNote && <span className="muted">業主備註：{outlet.clientNote}</span>}
            {outlet.addedByClient && <span className="muted">{requested ? '業主想加的，點開填種類和高度' : '業主補充的'}</span>}
            {outlet.needsReview && <span className="text-warning">還沒看過</span>}
          </span>
          {!requested && (
            <span className="outlet-row__numbers">
              <strong>×{outlet.quantity}</strong>
              <span className="muted">{heightText(outlet.heightCm)}</span>
            </span>
          )}
        </button>
        <PlanSpotLink kind="outlet" id={outlet.id} name={outletTitle(outlet)} />
      </div>
      <RowEditor rows={rows} row={outlet.id}>
        <ListItemPanel
          start={startingDraft(outlet)}
          what={outletTitle(requested ? startingDraft(outlet) : outlet)}
          spaces={spaces}
          confirmed={confirmed}
          undoable={!requested}
          fields={(draft, onChange) => <OutletFields value={draft} onChange={onChange} />}
          incomplete={(draft) => !draft.kind.trim()}
          problemOf={(draft) => (outletListed(others, draft) ? '這個空間已經有同樣用途和高度的一項' : '')}
          onDone={() => rows.close(outlet.id)}
          onSave={onSave}
          onRemove={onRemove}
        />
      </RowEditor>
    </li>
  )
}

export default OutletRow
