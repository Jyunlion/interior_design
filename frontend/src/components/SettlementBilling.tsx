import { useState } from 'react'
import { Link } from 'react-router'
import type { Case } from '../api/types.ts'
import { casePageApi } from '../api/casePage.ts'
import { milestoneSplitAnchor } from '../lib/billingTrigger.ts'
import { billingDuePath } from '../lib/casePlaces.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { billingReadyMilestones, installmentLabel } from '../lib/installments.ts'
import { combinedRequestLabel } from '../lib/payments.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import ActionBar from './ActionBar.tsx'
import { CombinedPaymentForm } from './CombinedPaymentRequest.tsx'
import StudioGateNotice from './StudioGateNotice.tsx'

function SettlementBilling({ caseData, due }: { caseData: Case; due: number }) {
  const payments = useLoaded(`payments:${caseData.id}`, () => casePageApi.listPayments(caseData.id))
  const gate = useStudioGate('payment')
  const [open, setOpen] = useState(false)
  const ready = billingReadyMilestones(payments.value?.milestones ?? [])
  if (payments.value?.milestones.length === 0 && due > 0) {
    return (
      <ActionBar status={`還沒設付款期數，設好才能請款 ${unbrokenMoney(due)}`} statusTone="due">
        <Link className="button button--primary" to={`/cases/${caseData.id}?tab=payments#${milestoneSplitAnchor}`}>
          設定付款期數 ›
        </Link>
      </ActionBar>
    )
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
