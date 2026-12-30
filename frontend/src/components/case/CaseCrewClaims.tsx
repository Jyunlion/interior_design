import { Suspense, useEffect, useState } from 'react'
import type { CrewClaim } from '../../api/types.ts'
import { crewClaimAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { needsNetworkMessage } from '../../lib/network.ts'
import { announceRecorded } from '../../lib/recorded.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import { crewClaimsAnchor } from '../../lib/casePlaces.ts'

const CrewClaimItem = lazyPage(() => import('./CrewClaimItem.tsx'))

type Props = { caseId: number; open?: boolean; onChanged?: () => void; onAlerts?: ReportCaseAlerts }

function CaseCrewClaims({ caseId, open = true, onChanged, onAlerts }: Props) {
  const [claims, setClaims] = useState<CrewClaim[]>([])
  const [resolved, setResolved] = useState<ReadonlyMap<number, CrewClaim>>(new Map())
  const [error, setError] = useState('')
  const [workingId, setWorkingId] = useState<number | null>(null)

  const { load } = useFreshLoad(
    `${caseId}:${open}`,
    () => casePageApi.listCrewClaims(caseId),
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
  const working = pending.some(({ id }) => id === workingId) ? workingId : null
  const waiting = pending.filter((claim) => !resolved.has(claim.id)).length
  const markResolved = (claim: CrewClaim) => {
    setResolved((current) => new Map(current).set(claim.id, claim))
    setError('')
    onChanged?.()
    announceRecorded(caseId)
  }
  const changed = () => {
    void load()
    onChanged?.()
  }
  const conflicted = (message: string) => {
    changed()
    announceRecorded(caseId)
    setError(message)
  }
  const replacedBy = (claim: CrewClaim) => claims.find((earlier) => earlier.id === claim.resubmittedFrom)
  return (
    <>
      {folded && <ErrorText message={error} />}
      <section id={crewClaimsAnchor} className="stack case-claims" aria-label="師傅請款" hidden={folded}>
        {open && (
          <h2 className="section-title">
            師傅請款{waiting > 0 && <span className="muted">（{waiting} 筆待核對）</span>}
          </h2>
        )}
        <ErrorText message={error} />
        <Suspense fallback={<p className="muted">載入中…</p>}>
          {pending.length > 0 && (
            <ul className="group">
              {pending.map((claim) => (
                <CrewClaimItem key={claim.id} claim={claim} waiting={working !== null && working !== claim.id} onWorking={(open) => setWorkingId(open ? claim.id : null)} before={replacedBy(claim)} resolved={resolved.get(claim.id)} onResolved={markResolved} onChanged={changed} onConflict={conflicted} />
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <details>
              <summary className="muted">{open ? '' : '師傅請款・'}已處理 {done.length} 筆</summary>
              <ul className="group">
                {done.map((claim) => (
                  <CrewClaimItem key={claim.id} claim={claim} before={replacedBy(claim)} onResolved={markResolved} onChanged={changed} onConflict={conflicted} />
                ))}
              </ul>
            </details>
          )}
        </Suspense>
      </section>
    </>
  )
}

export default CaseCrewClaims
