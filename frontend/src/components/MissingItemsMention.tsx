import type { MissingItemsState } from '../lib/useMissingItems.ts'
import '../styles/missing-items.css'

function MissingItemsMention({ missing }: { missing: MissingItemsState }) {
  if (missing.seen || missing.needed.length === 0) {
    return null
  }
  return (
    <button type="button" className="action-bar__unpriced missing-items-mention" onClick={missing.open}>
      <span>可能漏了 {missing.needed.length} 項</span>
      <span className="action-bar__unpriced-jump">看一下 ›</span>
    </button>
  )
}

export default MissingItemsMention
