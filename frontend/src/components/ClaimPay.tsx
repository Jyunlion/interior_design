import { Link } from 'react-router'
import type { CrewClaim } from '../api/types.ts'
import { agreedLabel, claimStanding, countedBefore } from '../lib/claimPay.ts'
import { claimStagesLine } from '../lib/claimStages.ts'
import { claimPayee } from '../lib/crewClaims.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { scheduleAnchor } from '../lib/schedule.ts'
import '../styles/claim-pay.css'
import Money from './Money.tsx'

export type CheckedClaim = Pick<CrewClaim, 'caseId' | 'crewAssignmentId' | 'amount' | 'trade' | 'crewName' | 'claimant' | 'pay'>

function Figure({ label, amount }: { label: string; amount: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <Money amount={amount} />
      </dd>
    </div>
  )
}

function NotAgreed({ claim, paid }: { claim: CheckedClaim; paid: number }) {
  return (
    <>
      <p className="text-warning">還沒議定工錢，沒有金額可以核對。{paid > 0 && `這次進場已付 ${unbrokenMoney(paid)}。`}</p>
      <Link to={`/cases/${claim.caseId}?tab=schedule#${scheduleAnchor(claim.crewAssignmentId)}`}>補上議定工錢</Link>
    </>
  )
}

function ClaimPay({ claim }: { claim: CheckedClaim }) {
  const { pay } = claim
  if (!pay) {
    return null
  }
  const standing = claimStanding(claim)
  const stagesLine = claimStagesLine(pay.stages, countedBefore(pay, claim.amount), claim.amount)
  const direct = pay.direct ?? 0
  const spentOn = `${claimPayee(claim)}的${claim.trade.trim()}`
  return (
    <div className="claim-pay" role="group" aria-label="和議定工錢核對">
      {standing ? (
        <>
          <dl className="claim-pay__figures">
            <Figure label={agreedLabel(pay)} amount={standing.agreed} />
            <Figure label="已付" amount={standing.paid} />
            <Figure label="還剩" amount={standing.left} />
          </dl>
          {stagesLine && <p>{stagesLine}</p>}
          {standing.unpaid > 0 && <p className="hint">還剩的已扣掉先前還沒付的 {unbrokenMoney(standing.unpaid)}。</p>}
          {direct > 0 && <p className="hint">支出裡另外記的{spentOn} {unbrokenMoney(direct)} 已算在裡面。</p>}
          {standing.over > 0 && <p className="claim-pay__over text-danger">這筆超過 {unbrokenMoney(standing.over)}</p>}
        </>
      ) : (
        <NotAgreed claim={claim} paid={pay.paid} />
      )}
      {pay.elsewhere > 0 && (
        <p className="text-warning">
          支出裡另外記過{spentOn} {unbrokenMoney(pay.elsewhere)}，沒算在上面，請一起核對。
        </p>
      )}
    </div>
  )
}

export default ClaimPay
