import { Link } from 'react-router'
import type { OpenMaterialOrder } from '../../api/types.ts'
import { materialOrdersAnchor, materialOrderWarningLines } from '../../lib/materialOrders.ts'

function DeliveryList({ orders, today }: { orders: OpenMaterialOrder[]; today: string }) {
  return (
    <ul className="group">
      {orders.map((order) => (
        <li key={order.id}>
          <Link className="group__link" to={`/cases/${order.caseId}?tab=selections#${materialOrdersAnchor}`}>
            <span className="group__main">
              <span className="group__title">到貨：{order.item}</span>
              <span className="muted">{[order.caseName, order.vendor, order.trade && `${order.trade}用`].filter(Boolean).join('・')}</span>
              {materialOrderWarningLines(order, today).map((line) => (
                <span key={line} className="text-danger">
                  {line}
                </span>
              ))}
            </span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default DeliveryList
