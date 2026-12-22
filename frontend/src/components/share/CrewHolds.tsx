import { useState } from 'react'
import { type CrewHold, crewHoldsTitle, foldedHolds } from '../../lib/crewHolds.ts'

function CrewHolds({ holds }: { holds: CrewHold[] }) {
  const [all, setAll] = useState(false)
  if (holds.length === 0) {
    return null
  }
  const hidden = foldedHolds(holds)
  const folded = hidden > 0 && !all
  const shown = folded ? holds.slice(0, holds.length - hidden) : holds
  return (
    <section className="notice notice--warning crew-holds" aria-label={crewHoldsTitle}>
      <h2>
        {crewHoldsTitle}
        {holds.length > 1 && <span className="crew-holds__count">（{holds.length} 項）</span>}
      </h2>
      <ul className={folded ? 'crew-holds__short' : undefined}>
        {shown.map((hold) => (
          <li key={hold.key}>
            <strong>{hold.what}</strong>：{hold.why}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" className="crew-holds__toggle" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? '收起' : `還有 ${hidden} 項先不要做，按這裡看`}
          <span aria-hidden="true">{all ? '▴' : '▾'}</span>
        </button>
      )}
    </section>
  )
}

export default CrewHolds
