import { useState } from 'react'
import { Link } from 'react-router'
import type { Case, PaymentMilestone } from '../api/types.ts'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'
import { milestoneSplitAnchor } from '../lib/billingTrigger.ts'
import { billingDuePath } from '../lib/casePlaces.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { billingReadyMilestones, installmentLabel } from '../lib/installments.ts'
import { combinedRequestLabel } from '../lib/payments.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import ActionBar from './ActionBar.tsx'
import ErrorText from './ErrorText.tsx'
import { CombinedPaymentForm } from './CombinedPaymentRequest.tsx'
import StudioGateNotice from './StudioGateNotice.tsx'

function RestOfSettlement({ caseId, rest, onAdded }: { caseId: number; rest: number; onAdded: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function add() {
    setBusy(true)
    try {
      await paymentsApi.addSettlementRest(caseId)
      setError('')
      onAdded()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <ErrorText message={error} />
      <ActionBar status={`各期加起來比結算少 ${unbrokenMoney(rest)}`} statusTone="due">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void add()}>
          {busy ? '處理中…' : `補一期 ${unbrokenMoney(rest)}，再請款`}
        </button>
      </ActionBar>
    </>
  )
}

type Props = { caseData: Case; due: number; rest: number; milestones: PaymentMilestone[] | undefined; onAdded: () => void }

function SettlementBilling({ caseData, due, rest, milestones, onAdded }: Props) {
  const gate = useStudioGate('payment')
  const [open, setOpen] = useState(false)
  const ready = billingReadyMilestones(milestones ?? [])
  if (milestones?.length === 0 && due > 0) {
    return (
      <ActionBar status={`還沒設付款期數，設好才能請款 ${unbrokenMoney(due)}`} statusTone="due">
        <Link className="button button--primary" to={`/cases/${caseData.id}?tab=payments#${milestoneSplitAnchor}`}>
          設定付款期數 ›
        </Link>
      </ActionBar>
    )
  }
  if (rest > 0) {
    return <RestOfSettlement caseId={caseData.id} rest={rest} onAdded={onAdded} />
  }
  if (ready.length === 0) {
    return null
  }
  const items = ready.map((milestone) => ({ milestoneId: milestone.id, name: installmentLabel(milestone), amount: milestone.amount }))
  if (open) {
    return <CombinedPaymentForm caseName={caseData.name} clientName={caseData.clientName} items={items} onCancel={() => setOpen(false)} />
  }
  return (
    <>
      <StudioGateNotice gate={gate} />
      <ActionBar status={items.map(({ name }) => name).join('、')}>
        {items.length === 1 ? (
          <Link className="button button--primary" to={billingDuePath(caseData.id)}>
            去請款 {unbrokenMoney(items[0].amount)} ›
          </Link>
        ) : (
          <button type="button" className="button button--primary" disabled={gate.checking} onClick={() => gate.guard(() => setOpen(true))}>
            {gate.checking ? '處理中…' : combinedRequestLabel(items)}
          </button>
        )}
      </ActionBar>
    </>
  )
}

export default SettlementBilling
