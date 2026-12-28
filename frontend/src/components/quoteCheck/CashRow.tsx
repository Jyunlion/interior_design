import type { CashGapSuggestion } from '../../api/cashGap.ts'
import { lowestText, suggestionResult, suggestionText } from '../../lib/cashGap.ts'
import type { Finding } from '../../lib/quoteSendCheck.ts'
import CheckRow from './CheckRow.tsx'

type Props = {
  finding: Extract<Finding, { kind: 'cash' }>
  stale: boolean
  busy: boolean
  onApply: (suggestion: CashGapSuggestion) => void
  onRecount: () => void
  onForget: () => void
}

function CashRow({ finding: { gap, lowest }, stale, busy, onApply, onRecount, onForget }: Props) {
  const [best] = gap.suggestions
  const fix = best && (
    <button type="button" className="button button--secondary button--small" aria-label={`套用：${suggestionText(best)}`} disabled={busy} onClick={() => onApply(best)}>
      套用
    </button>
  )
  const recount = (
    <button type="button" className="button button--secondary button--small" disabled={busy} onClick={onRecount}>
      儲存並重算
    </button>
  )
  return (
    <CheckRow title={`照這份分期，${lowestText({ ...gap, lowest })}`} about="分期要先墊錢" actions={stale ? recount : fix} busy={busy} onForget={onForget}>
      {stale ? (
        <p className="hint">報價剛改過，這是改之前算的。</p>
      ) : (
        <p className="hint">{best ? `${suggestionText(best)}：${suggestionResult(lowest, best)}。` : '調分期補不回來。可以和師傅談晚一點付，或先準備這筆錢。'}</p>
      )}
      {gap.usualOrder && <p className="hint">還沒排進場，先照平常的工種順序和天數推算。</p>}
    </CheckRow>
  )
}

export default CashRow
