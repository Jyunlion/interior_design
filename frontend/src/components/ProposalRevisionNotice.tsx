import { useState } from 'react'
import { Link } from 'react-router'
import type { ExtraRevision, Proposal } from '../api/types.ts'
import { formatMoney } from '../lib/format.ts'
import { revisionCountText } from '../lib/proposals.ts'
import ErrorText from './ErrorText.tsx'
import NoticeRow from './sheet/NoticeRow.tsx'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'

type Props = { proposal: Proposal; open?: boolean; onBilled: () => Promise<void> }

function ProposalRevisionNotice({ proposal, open, onBilled }: Props) {
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const { revision, caseId } = proposal
  if (!revision) {
    return null
  }
  const over = revision.number - revision.included
  const billed = revision.billed ?? 0
  if (over <= 0) {
    return <p className="muted proposal-revisions">{revisionCountText(revision)}</p>
  }

  async function bill(extra: ExtraRevision) {
    setBusy(true)
    try {
      await paymentsApi.addExtraRevision(caseId, extra.number)
      setAdded(extra.name)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    await onBilled()
    setBusy(false)
  }

  return (
    <NoticeRow title={`${revisionCountText(revision)}，超出 ${over} 次${billed > 0 ? `，本案已加收 ${billed} 次` : ''}`} open={open}>
      {!revision.extra && <p>委託單寫明超出的次數另行討論。</p>}
      {revision.extra && billed < over && (
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void bill(revision.extra!)}>
          加收一次修改 {formatMoney(revision.extra.amount)}
        </button>
      )}
      {added && (
        <p role="status">
          已加「{added}」，還沒請款。<Link to={`/cases/${caseId}?tab=payments`}>到帳務請款</Link>
        </p>
      )}
      <ErrorText message={error} />
    </NoticeRow>
  )
}

export default ProposalRevisionNotice
