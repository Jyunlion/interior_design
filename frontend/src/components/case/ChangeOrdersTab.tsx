import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, ChangeOrder } from '../../api/types.ts'
import { openedLabel, useLinkOpens } from '../../lib/linkOpens.ts'
import ActionBar from '../ActionBar.tsx'
import CaseClientRequests from './CaseClientRequests.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'

function ChangeOrdersTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const [orders, setOrders] = useState<ChangeOrder[] | null>(null)
  const [error, setError] = useState('')
  const findOpen = useLinkOpens(caseData.id)

  useEffect(() => {
    api
      .listChangeOrders(caseData.id)
      .then(setOrders)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  return (
    <section className="stack">
      <ErrorText message={error} />
      <CaseClientRequests caseId={caseData.id} clientName={caseData.clientName} orders={orders ?? []} onChanged={onChanged} />
      {orders?.length === 0 && <p className="empty">目前沒有變更單。現場要追加或減項時，先開變更單讓業主在 LINE 點連結同意，再請師傅施作。</p>}
      {orders && orders.length > 0 && (
        <ul className="group">
          {orders.map((order) => (
            <li key={order.id}>
              <Link className="group__link" to={`/change-orders/${order.id}`}>
                <span className="group__main">
                  <span className="group__title">
                    #{order.number} {order.title}
                  </span>
                  <span>
                    <StatusBadge status={order.status} />
                  </span>
                  {order.status === 'sent' && <span className="muted">{openedLabel(findOpen('change_order', order.id))}</span>}
                </span>
                <Money amount={order.total} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ActionBar>
        <Link className="button button--primary" to={`/cases/${caseData.id}/change-orders/new`}>
          開變更單
        </Link>
      </ActionBar>
    </section>
  )
}

export default ChangeOrdersTab
