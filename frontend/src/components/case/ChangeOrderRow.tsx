import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { ChangeOrder } from '../../api/types.ts'
import { signedAmount } from '../../lib/budgetGap.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

type Props = { order: ChangeOrder; turn?: 'yours' | 'client'; facts?: ReactNode; children?: ReactNode }

function ChangeOrderRow({ order, turn, facts, children }: Props) {
  const photoId = order.photoIds?.[0]
  return (
    <li className={`change-row${turn ? ` change-row--${turn}` : ''}`}>
      {photoId && (
        <span className="change-row__photo">
          <img src={thumbUrl(photoUrl(photoId))} alt="" loading="lazy" />
          {order.photoIds.length > 1 && <span aria-hidden="true">{order.photoIds.length} 張</span>}
        </span>
      )}
      <div className="change-row__main">
        <div className="change-row__head">
          <Link className="change-row__link" to={`/change-orders/${order.id}`}>
            #{order.number} {order.title}
          </Link>
          <span className="money">{order.total === 0 ? '金額不變' : signedAmount(order.total)}</span>
        </div>
        <div className="change-row__foot">
          {facts && <div className="change-row__facts">{facts}</div>}
          {children}
        </div>
      </div>
    </li>
  )
}

export default ChangeOrderRow
