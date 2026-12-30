import { Suspense, useEffect, useState } from 'react'
import type { CrewRequest } from '../../api/types.ts'
import { crewRequestAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { crewRequestsAnchor, openCount } from '../../lib/crewRequests.ts'
import ErrorText from '../ErrorText.tsx'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import { CrewRequestItem } from './lazyCrewRequest.ts'

type Props = { caseId: number; open?: boolean; onChanged?: () => void; onAlerts?: ReportCaseAlerts }

function CaseCrewRequests({ caseId, open: shown = true, onChanged, onAlerts }: Props) {
  const [requests, setRequests] = useState<CrewRequest[]>([])
  const [error, setError] = useState('')

  const { load } = useFreshLoad(caseId, () => casePageApi.listCrewRequests(caseId), setRequests, (failure) => setError(errorMessage(failure)))
  useEffect(() => onAlerts?.(crewRequestsAnchor, crewRequestAlerts(requests)), [requests, onAlerts])

  const waiting = openCount(requests)
  if (requests.length === 0) {
    return <ErrorText message={error} />
  }
  const folded = !shown && waiting > 0
  const open = requests.filter((request) => request.status === 'open')
  const handled = requests.filter((request) => request.status !== 'open')
  const changed = () => {
    load()
    onChanged?.()
  }
  return (
    <>
      {folded && <ErrorText message={error} />}
      <section id={crewRequestsAnchor} className="stack" aria-label="師傅要的東西" hidden={folded}>
        {shown && (
          <h2 className="section-title">
            師傅要的東西{waiting > 0 && <span className="muted">（{waiting} 項待處理）</span>}
          </h2>
        )}
        <ErrorText message={error} />
        <Suspense fallback={<p className="muted">載入中…</p>}>
          {open.length > 0 && (
            <ul className="group">
              {open.map((request) => (
                <CrewRequestItem key={request.id} request={request} onChanged={changed} />
              ))}
            </ul>
          )}
          {handled.length > 0 && (
            <details>
              <summary className="muted">{shown ? '' : '師傅要的東西・'}已處理 {handled.length} 項</summary>
              <ul className="group">
                {handled.map((request) => (
                  <CrewRequestItem key={request.id} request={request} onChanged={changed} />
                ))}
              </ul>
            </details>
          )}
        </Suspense>
      </section>
    </>
  )
}

export default CaseCrewRequests
