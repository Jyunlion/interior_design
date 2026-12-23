import type { UnpricedEntry } from '../lib/items.ts'

type Props = {
  entries: UnpricedEntry[]
  missing?: '單價' | '數量'
  onJump: (key: string) => void
}

function UnpricedNotice({ entries, missing = '單價', onJump }: Props) {
  if (entries.length === 0) {
    return null
  }
  return (
    <button type="button" className="action-bar__unpriced" onClick={() => onJump(entries[0].key)}>
      <span>還有 {entries.length} 項未填{missing}</span>
      <span className="action-bar__unpriced-jump">跳到第一項 ›</span>
    </button>
  )
}

export default UnpricedNotice
