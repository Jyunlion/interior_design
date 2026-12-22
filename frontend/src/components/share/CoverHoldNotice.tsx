import type { CoverHold } from '../../api/types.ts'
import { coverHoldText, coverHoldTitle } from '../../lib/coverHolds.ts'

function CoverHoldNotice({ holds }: { holds: CoverHold[] }) {
  if (holds.length === 0) {
    return null
  }
  return (
    <section className="notice notice--warning crew-handoff" aria-label={coverHoldTitle}>
      <h2>{coverHoldTitle}</h2>
      {holds.map((hold, index) => (
        <p key={`${index}-${hold.trade}`}>{coverHoldText(hold)}</p>
      ))}
    </section>
  )
}

export default CoverHoldNotice
