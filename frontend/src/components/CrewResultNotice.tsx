import { useEffect, useState } from 'react'
import type { CrewIssue } from '../api/types.ts'
import { crewIssueMessage } from '../lib/crewIssues.ts'
import { newPayText } from '../lib/crewIssuePay.ts'
import CrewPayOffer from './CrewPayOffer.tsx'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'
import { casePageApi } from '../api/casePage.ts'
import { visitsApi } from '../api/visits.ts'
import { errorMessage } from '../api/request.ts'

type Props = { caseId: number; orderId: number; quiet?: boolean; onSettled: () => void }

function CrewResultNotice({ caseId, orderId, quiet = false, onSettled }: Props) {
  const [issue, setIssue] = useState<CrewIssue | null>(null)
  const [token, setToken] = useState('')
  const [newPay, setNewPay] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    casePageApi
      .listCrewIssues(caseId)
      .then((listed) => setIssue(listed.find((candidate) => candidate.changeOrderId === orderId && candidate.resultUntold) ?? null))
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId, orderId])

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (!issue) {
    return <ErrorText message={error} />
  }

  const { payOffer } = issue
  const crew = issue.crewName || issue.reporter
  const openLink = async () => setToken((await casePageApi.crewAssignmentLink(issue.crewAssignmentId)).token)
  const tellWithPay = (amount: number | null) =>
    run(async () => {
      if (payOffer && amount !== null) {
        await visitsApi.setCrewAgreedPay(issue.crewAssignmentId, amount, undefined, [{ issueId: issue.id, included: issue.changeOrderStatus === 'approved' }])
        setNewPay(newPayText(payOffer.agreedPay, amount))
      }
      await openLink()
    })
  const settle = (action: () => Promise<unknown>) =>
    run(async () => {
      await action()
      onSettled()
    })

  return (
    <section className="notice notice--warning stack" aria-label="告訴師傅業主的決定">
      <strong>業主決定好了，還沒告訴{crew || '師傅'}</strong>
      {token ? (
        <ShareActions
          reveal
          token={token}
          message={crewIssueMessage(issue, newPay)}
          title="傳 LINE 告訴師傅"
          previewLabel="預覽師傅畫面"
          onShared={() => void settle(() => visitsApi.recordCrewIssueLineSent(issue.id))}
        />
      ) : (
        <>
          {payOffer && <CrewPayOffer offer={payOffer} trade={issue.trade.trim()} busy={busy} onChoose={(amount) => void tellWithPay(amount)} />}
          <div className="button-row">
            {!payOffer && (
              <button type="button" className={`button ${quiet ? 'button--secondary' : 'button--primary'} button--small`} disabled={busy} onClick={() => void run(openLink)}>
                LINE 告訴師傅
              </button>
            )}
            <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void settle(() => visitsApi.dismissCrewIssueResult(issue.id))}>
              不用通知
            </button>
          </div>
        </>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default CrewResultNotice
