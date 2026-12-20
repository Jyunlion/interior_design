import { Link } from 'react-router'
import type { CaseSummary } from '../../api/types.ts'
import { clientRefundsPath, overpaymentLabel, refundedNote } from '../../lib/settlement.ts'

type Props = {
  caseId: number
  summary: Pick<CaseSummary, 'refundedTotal' | 'overpaymentDue'>
  showRefunded: boolean
}

function CaseRefundLine({ caseId, summary, showRefunded }: Props) {
  const refunded = summary.refundedTotal ?? 0
  const due = summary.overpaymentDue ?? 0
  return (
    <>
      {showRefunded && refunded > 0 && <p className="muted">{refundedNote(refunded)}</p>}
      {due > 0 && (
        <p className="notice notice--action" role="status">
          <span>{overpaymentLabel(due)}</span>
          <Link className="button button--secondary button--small" to={clientRefundsPath(caseId)}>
            記錄退款
          </Link>
        </p>
      )}
    </>
  )
}

export default CaseRefundLine
