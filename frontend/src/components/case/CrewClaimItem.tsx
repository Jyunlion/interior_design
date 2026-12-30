import type { CrewClaim } from '../../api/types.ts'
import { formatNearDateTime, unbrokenMoney } from '../../lib/format.ts'
import Money from '../Money.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { photoUrl } from '../../api/fileUrls.ts'
import { designerClaimStatus, shortfallReason, claimStatusBadge, claimStatusLabel } from '../../lib/crewClaimStatus.ts'
import CrewClaimActions from './CrewClaimActions.tsx'

type ClaimItemProps = { claim: CrewClaim; waiting?: boolean; onWorking?: (working: boolean) => void; before?: CrewClaim; resolved?: CrewClaim; onResolved: (claim: CrewClaim) => void; onChanged: () => void; onConflict: (message: string) => void }

function CrewClaimItem({ claim: listed, waiting, onWorking, before, resolved, onResolved, onChanged, onConflict }: ClaimItemProps) {
  const claim = resolved ?? listed
  const status = designerClaimStatus(claim)
  const recorded = claim.expenseAmount ?? claim.amount
  const why = shortfallReason(claim)

  return (
    <li className="group__item crew-claim">
      <div className="row">
        <Money amount={claim.amount} className="group__title" />
        <StatusBadge status={claimStatusBadge(status)} label={claimStatusLabel(status)} />
      </div>
      <span className="pre-wrap">{claim.description}</span>
      <span className="muted">
        {claim.trade}・{claim.claimant} {formatNearDateTime(claim.createdAt)} {claim.resubmittedFrom ? '修改後重送' : '從進場連結請款'}
        {before && before.amount !== claim.amount && `，原本請 ${unbrokenMoney(before.amount)}`}
      </span>
      {recorded !== claim.amount && <span className="muted">記成支出 {unbrokenMoney(recorded)}{why && `：${why}`}</span>}
      {claim.status === 'withdrawn' && claim.resolvedAt && <span className="muted">師傅 {formatNearDateTime(claim.resolvedAt)} {claim.resubmitted ? '改好重送' : '撤回'}</span>}
      {claim.status === 'returned' && <span className="muted">退回原因：{claim.returnReason}</span>}
      {claim.status === 'returned' && claim.resubmitted && <span className="muted">師傅已修改後重送</span>}
      <PhotoLinks ids={claim.photoIds} srcFor={photoUrl} alt="師傅附的請款單據" className="photo-grid--whole" />
      {listed.status === 'pending' && (
        <CrewClaimActions inBar waiting={waiting} onWorking={onWorking} claim={listed} onResolved={onResolved} onChanged={onChanged} onConflict={onConflict} />
      )}
    </li>
  )
}

export default CrewClaimItem
