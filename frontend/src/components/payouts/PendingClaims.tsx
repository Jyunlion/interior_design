import { useState } from 'react'
import { Link } from 'react-router'
import type { PendingCrewClaim } from '../../api/types.ts'
import { crewClaimsAnchor } from '../../lib/casePlaces.ts'
import { caseLabel } from '../../lib/caseLabel.ts'
import { casesText, claimsByPerson, sumOfItems } from '../../lib/payouts.ts'
import '../../styles/payout-claims.css'
import Money from '../Money.tsx'

const work = (claim: PendingCrewClaim) => [caseLabel(claim), claim.trade].filter(Boolean).join('・')

function ClaimLink({ claim, title, detail }: { claim: PendingCrewClaim; title: string; detail?: string }) {
  return (
    <Link className="group__link" to={`/cases/${claim.caseId}?tab=expenses#${crewClaimsAnchor}`}>
      <span className="group__main">
        <span className="group__title">{title}</span>
        {detail && <span className="muted">{detail}</span>}
      </span>
      <span className="payout-claim__amount">
        <Money amount={claim.amount} />
        <span className="muted">去核對</span>
      </span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </Link>
  )
}

function PersonClaims({ claims }: { claims: PendingCrewClaim[] }) {
  const [open, setOpen] = useState(false)
  const [first] = claims
  if (claims.length === 1) {
    return (
      <li>
        <ClaimLink claim={first} title={first.personName} detail={work(first)} />
      </li>
    )
  }
  return (
    <li>
      <button type="button" className="payout-claims" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="group__main">
          <span className="group__title">{first.personName}</span>
          <span className="muted">
            {casesText(claims)}・{claims.length} 筆
          </span>
        </span>
        <span className="payout-claim__amount">
          <Money amount={sumOfItems(claims)} />
          <span className="payout-claims__toggle">
            {open ? '收起' : '看每一筆'} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
          </span>
        </span>
      </button>
      {open && (
        <ul className="payout-claims__parts">
          {claims.map((claim) => (
            <li key={claim.id}>
              <ClaimLink claim={claim} title={work(claim)} />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function PendingClaims({ claims }: { claims: PendingCrewClaim[] }) {
  if (claims.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="師傅請款，還沒核對">
      <h2 className="section-title">
        <span>師傅請款，還沒核對</span>
        <Money amount={sumOfItems(claims)} />
      </h2>
      <p className="hint">核對後才會列進要付的名單。</p>
      <ul className="group">
        {claimsByPerson(claims).map((own) => (
          <PersonClaims key={own[0].id} claims={own} />
        ))}
      </ul>
    </section>
  )
}

export default PendingClaims
