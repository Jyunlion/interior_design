import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { PaymentMilestone, StopNotice, StopNoticeBilling } from '../api/types.ts'
import { paymentMessage } from '../lib/payments.ts'
import { preBreakBillingTotal, preBreakReadyText } from '../lib/stopNotices.ts'
import { formatMoney } from '../lib/format.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import ShareActions from './ShareActions.tsx'
import StudioGateNotice from './StudioGateNotice.tsx'

type Props = { notice: Pick<StopNotice, 'cases' | 'billing'> }

function PreBreakBilling({ notice }: Props) {
  const [requested, setRequested] = useState<Record<number, PaymentMilestone>>({})
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const studioGate = useStudioGate('payment')
  const caseOf = (caseId: number) => notice.cases.find((c) => c.caseId === caseId)

  async function request(item: StopNoticeBilling) {
    setBusyId(item.milestoneId)
    try {
      const milestone = await api.requestPayment(item.milestoneId)
      setRequested((current) => ({ ...current, [item.milestoneId]: milestone }))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusyId(null)
    }
  }

  if (notice.billing.length === 0) {
    return <p className="hint">套用的案件停工前沒有可以請的款。</p>
  }
  return (
    <section className="stack" aria-label="停工前可以請的款">
      <h3>停工前可以請的款</h3>
      <p className="hint">請款時機已到，或依排程會在停工前到的工程款。趁停工前請款，過年前把錢收進來。</p>
      <ul className="group">
        {notice.billing.map((item) => {
          const linked = caseOf(item.caseId)
          const caseName = linked?.name ?? ''
          const milestone = requested[item.milestoneId]
          return (
            <li key={item.milestoneId} className="group__item">
              <div className="row">
                <span className="group__main">
                  <span className="group__title">
                    {caseName}・第 {item.ordinal} 期 {item.name}
                  </span>
                  <span className="muted">{milestone ? '已請款' : preBreakReadyText(item)}</span>
                </span>
                <Money amount={item.amount} />
              </div>
              {milestone ? (
                <ShareActions
                  token={milestone.shareToken}
                  message={paymentMessage({ name: caseName, clientName: linked?.clientName ?? '' }, milestone)}
                  title="請款通知連結"
                  previewLabel="預覽請款連結"
                />
              ) : item.readyNow ? (
                <button
                  type="button"
                  className="button button--primary button--small"
                  aria-label={`${caseName}第 ${item.ordinal} 期請款`}
                  disabled={busyId !== null}
                  onClick={() => studioGate.guard(() => void request(item))}
                >
                  請款 {formatMoney(item.amount)}
                </button>
              ) : (
                <Link className="button button--secondary button--small" to={`/cases/${item.caseId}?tab=payments`}>
                  到帳務請款
                </Link>
              )}
            </li>
          )
        })}
      </ul>
      <p className="row">
        <strong>停工前可請合計</strong>
        <Money amount={preBreakBillingTotal(notice.billing)} />
      </p>
      <StudioGateNotice gate={studioGate} />
      <ErrorText message={error} />
    </section>
  )
}

export default PreBreakBilling
