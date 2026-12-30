import { useState } from 'react'
import { Link } from 'react-router'
import type { PaymentMilestone, StopNotice, StopNoticeBilling } from '../api/types.ts'
import { requestLineLabel } from '../lib/activeSend.ts'
import { billingByCase, paymentMessage, totalBilledDue } from '../lib/payments.ts'
import { preBreakBillingTotal, preBreakReadyText } from '../lib/stopNotices.ts'
import { formatMoney } from '../lib/format.ts'
import { unreportedDue } from '../lib/moneyDue.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import CombinedPaymentRequest from './CombinedPaymentRequest.tsx'
import LookupNote from './LookupNote.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import ShareActions from './ShareActions.tsx'
import StudioGateNotice from './StudioGateNotice.tsx'
import { paymentsApi } from '../api/payments.ts'
import { reportsApi } from '../api/reports.ts'
import { errorMessage } from '../api/request.ts'

type Props = { notice: Pick<StopNotice, 'cases' | 'billing'> }

function PreBreakBilling({ notice }: Props) {
  const [requested, setRequested] = useState<Record<number, PaymentMilestone>>({})
  const [latestId, setLatestId] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [combinedCases, setCombinedCases] = useState<number[]>([])
  const [togetherIds, setTogetherIds] = useState<number[]>([])
  const studioGate = useStudioGate('payment')
  const [checkingId, setCheckingId] = useState<number | null>(null)
  const billedBefore = useLoaded(notice.billing.length > 0 ? 'billed-before-break' : null, reportsApi.receivables)
  const caseOf = (caseId: number) => notice.cases.find((c) => c.caseId === caseId)

  async function request(item: StopNoticeBilling) {
    setBusyId(item.milestoneId)
    try {
      const milestone = await paymentsApi.requestPayment(item.milestoneId)
      setRequested((current) => ({ ...current, [item.milestoneId]: milestone }))
      setLatestId(item.milestoneId)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusyId(null)
    }
  }

  function requestedTogether(caseId: number, milestones: PaymentMilestone[]) {
    setRequested((current) => ({ ...current, ...Object.fromEntries(milestones.map((m) => [m.id, m])) }))
    setCombinedCases((current) => [...current, caseId])
    setLatestId(null)
    setTogetherIds((current) => [...current, ...milestones.map((m) => m.id)])
  }

  function dueTogether(caseId: number): number {
    const before = (billedBefore.value?.receivables ?? []).filter(({ milestoneId }) => !requested[milestoneId])
    return unreportedDue(before, caseId) + totalBilledDue(notice.billing.filter((item) => item.caseId === caseId).flatMap(({ milestoneId }) => requested[milestoneId] ?? []))
  }

  const combinable = billingByCase(notice.billing.filter((item) => item.readyNow && !requested[item.milestoneId])).filter((group) => group.items.length >= 2)
  const combinedGroups = [
    ...combinable,
    ...combinedCases.filter((caseId) => !combinable.some((group) => group.caseId === caseId)).map((caseId) => ({ caseId, items: [] })),
  ]

  if (notice.billing.length === 0) {
    return <p className="hint">套用的案件停工前沒有可以請的款。</p>
  }
  return (
    <section className="stack" aria-label="停工前可以請的款">
      <h3>停工前可以請的款</h3>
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
                  <span className="muted">{milestone ? (togetherIds.includes(item.milestoneId) ? '已一起請款' : '已請款') : preBreakReadyText(item)}</span>
                </span>
                <Money amount={item.amount} />
              </div>
              {milestone && (togetherIds.includes(item.milestoneId) || billedBefore.phase !== 'ready') ? null : milestone ? (
                <ShareActions
                  reveal
                  token={milestone.shareToken}
                  message={paymentMessage({ name: caseName, clientName: linked?.clientName ?? '' }, milestone, dueTogether(item.caseId))}
                  title="請款通知連結"
                  previewLabel="預覽請款連結"
                  lineTone={latestId === item.milestoneId ? 'primary' : 'secondary'}
                  lineLabel={requestLineLabel(milestone, latestId === item.milestoneId ? 'primary' : 'secondary')}
                />
              ) : item.readyNow ? (
                <button
                  type="button"
                  className="button button--primary button--small"
                  aria-label={`請款 ${formatMoney(item.amount)}：${caseName}第 ${item.ordinal} 期`}
                  disabled={busyId !== null || studioGate.checking}
                  onClick={() => {
                    setCheckingId(item.milestoneId)
                    studioGate.guard(() => void request(item))
                  }}
                >
                  {studioGate.checking && checkingId === item.milestoneId ? '處理中…' : `請款 ${formatMoney(item.amount)}`}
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
      <LookupNote need={billedBefore} loading="正在加總還沒付的款…" failed="之前請了還沒付的款沒載入，載入後才能傳請款。" />
      {billedBefore.phase === 'ready' && combinedGroups.map((group) => {
        const linked = caseOf(group.caseId)
        return (
          <CombinedPaymentRequest
            key={group.caseId}
            caseName={linked?.name ?? ''}
            clientName={linked?.clientName ?? ''}
            items={group.items.map((item) => ({ milestoneId: item.milestoneId, name: `第 ${item.ordinal} 期 ${item.name}`, amount: item.amount }))}
            gate={studioGate}
            owedBefore={dueTogether(group.caseId)}
            onRequested={(milestones) => requestedTogether(group.caseId, milestones)}
            onDone={() => setCombinedCases((current) => current.filter((caseId) => caseId !== group.caseId))}
          />
        )
      })}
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
