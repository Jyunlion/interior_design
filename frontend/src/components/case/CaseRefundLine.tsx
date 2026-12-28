import type { CaseSummary } from '../../api/types.ts'
import { refundedNote } from '../../lib/refundText.ts'

function CaseRefundLine({ summary }: { summary: Pick<CaseSummary, 'refundedTotal'> }) {
  const refunded = summary.refundedTotal ?? 0
  return refunded > 0 ? <p className="muted">{refundedNote(refunded)}</p> : null
}

export default CaseRefundLine
