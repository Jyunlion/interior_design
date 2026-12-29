import type { ReactNode } from 'react'
import type { PlanPinKind } from '../../api/types.ts'
import type { RowEditors } from '../../lib/useRowEditors.ts'
import PlanSpotLink from '../plan/PlanSpotLink.tsx'
import RowEditor from '../RowEditor.tsx'
import '../../styles/sheets.css'

type Props = {
  id: number
  rows: RowEditors
  needsReview: boolean
  lead?: ReactNode
  pin?: { kind: PlanPinKind; name: string }
  editor: ReactNode
  children: ReactNode
}

function SheetRow({ id, rows, needsReview, lead, pin, editor, children }: Props) {
  return (
    <li id={`item-${id}`} className={needsReview ? 'sheet-item sheet-item--review' : 'sheet-item'}>
      <div className="sheet-row reveal-row">
        {lead}
        <button type="button" className="sheet-row__main" aria-expanded={rows.isOpen(id)} onClick={() => rows.toggle(id)}>
          {children}
          {needsReview && <span className="sheet-row__note text-warning">還沒看過</span>}
        </button>
        {pin && <PlanSpotLink kind={pin.kind} id={id} name={pin.name} look="icon" />}
      </div>
      <RowEditor rows={rows} row={id}>
        {editor}
      </RowEditor>
    </li>
  )
}

export default SheetRow
