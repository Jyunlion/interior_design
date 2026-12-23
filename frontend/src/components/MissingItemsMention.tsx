import type { MissingItemsState } from '../lib/useMissingItems.ts'
import '../styles/missing-items.css'

function MissingItemsMention({ missing }: { missing: MissingItemsState }) {
  if (missing.seen || missing.needed.length === 0) {
    return null
  }
  return (
    <button type="button" className="action-bar__unpriced missing-items-mention" onClick={missing.open}>
      <span>{missing.main.length > 0 ? missing.title : '還有常報的細項'}</span>
      <span className="action-bar__unpriced-jump">看一下 ›</span>
    </button>
  )
}

export default MissingItemsMention
