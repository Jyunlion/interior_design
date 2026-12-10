import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, ChangeOrder } from '../../api/types.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'

function ChangeOrdersTab({ caseData }: { caseData: Case }) {
  const [orders, setOrders] = useState<ChangeOrder[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .listChangeOrders(caseData.id)
      .then(setOrders)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  return (
    <section className="stack">
      <ErrorText message={error} />
      <p className="hint">現場要追加或減項時，先開變更單讓業主在 LINE 點連結同意，再請師傅施作。</p>
      <Link className="button button--primary button--block" to={`/cases/${caseData.id}/change-orders/new`}>
        新增變更單
      </Link>
      {orders.length === 0 && <p className="muted">目前沒有變更單。</p>}
      <ul className="list">
        {orders.map((order) => (
          <li key={order.id}>
            <Link className="row-link" to={`/change-orders/${order.id}`}>
              <span>
                #{order.number} {order.title} <StatusBadge status={order.status} />
              </span>
              <Money amount={order.total} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default ChangeOrdersTab
