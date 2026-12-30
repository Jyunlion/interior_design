import type { ReactNode } from 'react'
import TradeIcon from '../TradeIcon.tsx'
import PaperEdit, { type PaperAction } from './PaperEdit.tsx'

const stripes = Array.from({ length: 27 }, (_, index) => `M${index * 40} 0h20l-20 20h-20z`).join('')

function WarningTape() {
  return (
    <svg className="wall-tape" viewBox="0 0 1040 20" aria-hidden="true" focusable="false">
      <path d={stripes} />
    </svg>
  )
}

function SheetHead({ title, place, aside, icon = false, edit }: { title: string; place: string; aside?: ReactNode; icon?: boolean; edit?: PaperAction }) {
  return (
    <header className="wall-head">
      <WarningTape />
      <div className="wall-head__names">
        <h2>
          {icon && <TradeIcon trade={title} />}
          {title}
        </h2>
        <div className="wall-head__aside">
          {place ? <strong>{place}</strong> : edit && <strong className="paper-empty no-print">在哪裡？</strong>}
          {aside}
          <PaperEdit name="改地點" action={edit} />
        </div>
      </div>
    </header>
  )
}

export default SheetHead
