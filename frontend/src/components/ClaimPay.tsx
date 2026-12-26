import { Link } from 'react-router'
import type { CrewClaim } from '../api/types.ts'
import { claimStanding, countedBefore, dayRateText } from '../lib/claimPay.ts'
import { claimStagesLine } from '../lib/claimStages.ts'
import { claimPayee } from '../lib/crewClaims.ts'
import { unbrokenMoney, wholeAmounts } from '../lib/format.ts'
import { claimPayTable } from '../lib/payTable.ts'
import '../styles/claim-pay.css'
import PayTable from './PayTable.tsx'
import SaidOnThePhone from './phone/SaidOnThePhone.tsx'
import { scheduleAnchor } from '../lib/casePlaces.ts'

export type CheckedClaim = Pick<CrewClaim, 'caseId' | 'crewAssignmentId' | 'amount' | 'trade' | 'crewName' | 'claimant' | 'pay'>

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
  const table = claimPayTable(pay)
  const standing = claimStanding(claim)
  const stagesLine = claimStagesLine(pay.stages, countedBefore(pay, claim.amount), claim.amount)
  const direct = pay.direct ?? 0
  const spentOn = `${claimPayee(claim)}的${claim.trade.trim()}`
  return (
    <div className="claim-pay" role="group" aria-label="和議定工錢核對">
      {standing && table ? (
        <>
          <PayTable table={table} />
          {pay.dayRate && <p className="hint">{wholeAmounts(dayRateText(pay))}</p>}
          <p>
            這筆之前還可請 {unbrokenMoney(standing.left)}
            {standing.waiting > 0 && `，已扣掉先前待核對的 ${unbrokenMoney(standing.waiting)}`}
          </p>
          {stagesLine && <p>{stagesLine}</p>}
          {direct > 0 && <p className="hint">支出裡另外記的{spentOn} {unbrokenMoney(direct)} 已算在已記帳裡。</p>}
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
      {pay.phoneAgreements && <SaidOnThePhone agreements={pay.phoneAgreements} crewName={claim.crewName} />}
    </div>
  )
}

export default ClaimPay
