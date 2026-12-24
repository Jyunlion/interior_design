import type { WrongCell } from '../lib/itemIssues.ts'

type Props = {
  wrong: WrongCell[]
  onJump: (cells: WrongCell[]) => void
}

function UnpricedNotice({ wrong, onJump }: Props) {
  if (wrong.length === 0) {
    return null
  }
  const unpriced = wrong.every(({ text }) => text === '未填單價')
  return (
    <button type="button" className="action-bar__unpriced" onClick={() => onJump(wrong)}>
      <span>{unpriced ? `還有 ${wrong.length} 項未填單價` : `還有 ${wrong.length} 格要改`}</span>
      <span className="action-bar__unpriced-jump">跳到第一項 ›</span>
    </button>
  )
}

export default UnpricedNotice
