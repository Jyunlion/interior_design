import { type ReactNode, Suspense, useState } from 'react'
import type { ChangeOrder, ClientRequest } from '../../api/types.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import { RequestItem } from './lazyTabs.ts'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { caseId: number; clientName?: string; orders?: ChangeOrder[]; onChanged?: () => void; children?: ReactNode }

function CaseClientRequests({ caseId, clientName = '', orders = [], onChanged, children }: Props) {
  const [requests, setRequests] = useState<ClientRequest[]>([])
  const [shownIds, setShownIds] = useState<number[]>([])
  const [error, setError] = useState('')

  const show = (listed: ClientRequest[]) => {
    const waiting = listed.filter(({ status }) => status === 'received').map(({ id }) => id)
    setRequests(listed)
    setShownIds((shown) => [...new Set([...shown, ...waiting])])
  }

  const { load } = useFreshLoad(caseId, () => casePageApi.listClientRequests(caseId), show, (failure) => setError(errorMessage(failure)))

  const refresh = () => {
    void load()
    onChanged?.()
  }

  const list = (items: ClientRequest[]) => (
    <ul className="group">
      <Suspense>
        {items.map((request) => (
          <RequestItem key={request.id} request={request} context={{ caseId, clientName, orders }} onChanged={refresh} />
        ))}
      </Suspense>
    </ul>
  )
  const shown = requests.filter(({ id }) => shownIds.includes(id))
  const answered = requests.filter(({ id }) => !shownIds.includes(id))
  const open = requests.filter(({ status }) => status === 'received').length
  return (
    <>
      <ErrorText message={error} />
      {shown.length > 0 && (
        <section className="stack" aria-label="業主提問與調整">
          <h2 className="change-title">
            業主提問與調整{open > 0 && <span className="muted">（{open} 項待回覆）</span>}
          </h2>
          {list(shown)}
        </section>
      )}
      {children}
      {answered.length > 0 && (
        <details className="fold-list">
          <summary>
            <h2 className="fold-list__title">回覆過的提問</h2>
            <span className="muted">{answered.length} 項</span>
          </summary>
          {list(answered)}
        </details>
      )}
    </>
  )
}

export default CaseClientRequests
