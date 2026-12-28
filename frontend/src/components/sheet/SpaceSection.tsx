import type { ReactNode } from 'react'
import '../../styles/sheets.css'

function SpaceSection({ space, count, note, children }: { space: string; count: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="sheet-space" aria-label={space}>
      <div className="sheet-space__head">
        <h2>{space}</h2>
        <span className="muted">{count}</span>
      </div>
      {note}
      <ul className="group">{children}</ul>
    </section>
  )
}

export default SpaceSection
