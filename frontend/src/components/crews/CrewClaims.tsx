import { useState } from 'react'
import { Link } from 'react-router'
import type { CrewClaim, CrewContactClaim, CrewContactDetail } from '../../api/types.ts'
import { pendingClaimCount } from '../../lib/crewClaims.ts'
import { formatNearDate } from '../../lib/format.ts'
import CrewClaimActions from '../case/CrewClaimActions.tsx'
import CrewClaimsBatchRecord from '../CrewClaimsBatchRecord.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'
import StatusBadge from '../StatusBadge.tsx'
import CrewFold from './CrewFold.tsx'
import { claimStatusBadge, claimStatusLabel } from '../../lib/crewClaimStatus.ts'

const shownWaiting = 3

function ClaimLink({ claim }: { claim: CrewContactClaim }) {
  return (
    <Link className="group__link" to={`/cases/${claim.caseId}`}>
      <span className="group__main">
        <span className="group__title">{claim.caseName}</span>
        <span className="muted">{[claim.trade, formatNearDate(claim.createdAt), claim.description].filter(Boolean).join('・')}</span>
        {claim.status === 'returned' && claim.returnReason && <span className="muted">退回原因：{claim.returnReason}</span>}
        {claim.resubmitted && claim.status === 'returned' && <span className="muted">師傅已修改後重送</span>}
      </span>
      <span className="group__aside">
        <Money amount={claim.amount} />
        <StatusBadge status={claimStatusBadge(claim.status)} label={claimStatusLabel(claim.status)} />
      </span>
    </Link>
  )
}

type Props = { detail: CrewContactDetail; resolved: ReadonlyMap<number, CrewClaim['status']>; onResolved: (claim: CrewClaim) => void; onChanged: () => void }

function CrewClaims({ detail, resolved, onResolved, onChanged }: Props) {
  const [all, setAll] = useState(false)
  const [error, setError] = useState('')
  const claims = detail.claims.map((claim) => ({ ...claim, status: resolved.get(claim.id) ?? claim.status }))
  if (claims.length === 0) {
    return null
  }
  const waiting = pendingClaimCount(claims)
  const isOpen = (claim: CrewContactClaim) => claim.status === 'pending' || resolved.has(claim.id)
  const open = claims.filter(isOpen)
  const settled = claims.filter((claim) => !isOpen(claim))

  return (
    <section className="crew-part" aria-label="師傅請款">
      {open.length > 0 && (
        <h3 className="section-title">
          師傅請款{' '}
          <span className="muted">
            {claims.length} 筆{waiting > 0 && `・${waiting} 筆待核對`}
          </span>
        </h3>
      )}
      <CrewClaimsBatchRecord contactId={detail.contact.id} name={detail.contact.name} claims={claims} statementToken={detail.statementToken} onChanged={onChanged} />
      <ErrorText reveal message={error} />
      {open.length > 0 && (
        <ul className="group">
          {(all ? open : open.slice(0, shownWaiting)).map((claim) => (
            <li key={claim.id}>
              <ClaimLink claim={claim} />
              <div className="crew-contact-claim__actions">
                <CrewClaimActions
                  claim={claim}
                  onResolved={onResolved}
                  onChanged={onChanged}
                  onConflict={(message) => {
                    onChanged()
                    setError(message)
                  }}
                />
              </div>
            </li>
          ))}
          <MoreRows hidden={Math.max(0, open.length - shownWaiting)} open={all} onToggle={() => setAll(!all)} unit="筆" />
        </ul>
      )}
      {settled.length > 0 && (
        <CrewFold label="處理過的請款" title={open.length > 0 ? '處理過的請款' : '師傅請款'} status={`${settled.length} 筆`}>
          <ul className="crew-rows">
            {settled.map((claim) => (
              <li key={claim.id}>
                <ClaimLink claim={claim} />
              </li>
            ))}
          </ul>
        </CrewFold>
      )}
    </section>
  )
}

export default CrewClaims
