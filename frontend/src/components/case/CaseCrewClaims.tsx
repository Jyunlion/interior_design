import { Suspense, useEffect, useState } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { CrewClaim } from '../../api/types.ts'
import { crewClaimAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { claimStatusBadge, claimStatusLabel, crewClaimsAnchor, designerClaimStatus, shortfallReason } from '../../lib/crewClaims.ts'
import { formatNearDateTime, unbrokenMoney } from '../../lib/format.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { needsNetworkMessage } from '../../lib/network.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'

const CrewClaimActions = lazyPage(() => import('./CrewClaimActions.tsx'))

type ClaimItemProps = { claim: CrewClaim; before?: CrewClaim; resolved?: CrewClaim; onResolved: (claim: CrewClaim) => void; onChanged: () => void; onConflict: (message: string) => void }

function ClaimItem({ claim: listed, before, resolved, onResolved, onChanged, onConflict }: ClaimItemProps) {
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
      {claim.photoIds.length > 0 && (
        <div className="photo-grid photo-grid--whole">
          {claim.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt="師傅附的請款單據" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {listed.status === 'pending' && (
        <Suspense fallback={<p className="muted">載入中…</p>}>
          <CrewClaimActions claim={listed} onResolved={onResolved} onChanged={onChanged} onConflict={onConflict} />
        </Suspense>
      )}
    </li>
  )
}

type Props = { caseId: number; open?: boolean; onChanged?: () => void; onAlerts?: ReportCaseAlerts }

function CaseCrewClaims({ caseId, open = true, onChanged, onAlerts }: Props) {
  const [claims, setClaims] = useState<CrewClaim[]>([])
  const [resolved, setResolved] = useState<ReadonlyMap<number, CrewClaim>>(new Map())
  const [error, setError] = useState('')

  const { load } = useFreshLoad(
    `${caseId}:${open}`,
    () => api.listCrewClaims(caseId),
    (loaded) => {
      const stillPending = new Set(loaded.filter((claim) => claim.status === 'pending').map((claim) => claim.id))
      setClaims(loaded)
      setResolved((current) => new Map([...current].filter(([id]) => stillPending.has(id))))
    },
    (failure) => setError(errorMessage(failure)),
  )

  useEffect(
    () => onAlerts?.(crewClaimsAnchor, crewClaimAlerts(claims.filter((claim) => claim.status === 'pending' && !resolved.has(claim.id)))),
    [claims, resolved, onAlerts],
  )

  const folded = !open && claims.some((claim) => claim.status === 'pending')
  if (claims.length === 0) {
    return open || error !== needsNetworkMessage ? <ErrorText message={error} /> : null
  }
  const pending = claims.filter((claim) => claim.status === 'pending')
  const done = claims.filter((claim) => claim.status !== 'pending')
  const waiting = pending.filter((claim) => !resolved.has(claim.id)).length
  const markResolved = (claim: CrewClaim) => {
    setResolved((current) => new Map(current).set(claim.id, claim))
    setError('')
    onChanged?.()
  }
  const changed = () => {
    void load()
    onChanged?.()
  }
  const conflicted = (message: string) => {
    changed()
    setError(message)
  }
  const replacedBy = (claim: CrewClaim) => claims.find((earlier) => earlier.id === claim.resubmittedFrom)
  return (
    <>
      {folded && <ErrorText message={error} />}
      <section id={crewClaimsAnchor} className="stack" aria-label="師傅請款" hidden={folded}>
        {open && (
          <h2 className="section-title">
            師傅請款{waiting > 0 && <span className="muted">（{waiting} 筆待核對）</span>}
          </h2>
        )}
        <ErrorText message={error} />
        {pending.length > 0 && (
          <ul className="group">
            {pending.map((claim) => (
              <ClaimItem key={claim.id} claim={claim} before={replacedBy(claim)} resolved={resolved.get(claim.id)} onResolved={markResolved} onChanged={changed} onConflict={conflicted} />
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <details>
            <summary className="muted">{open ? '' : '師傅請款・'}已處理 {done.length} 筆</summary>
            <ul className="group">
              {done.map((claim) => (
                <ClaimItem key={claim.id} claim={claim} before={replacedBy(claim)} onResolved={markResolved} onChanged={changed} onConflict={conflicted} />
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  )
}

export default CaseCrewClaims
