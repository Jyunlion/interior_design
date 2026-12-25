import type { MaterialOrder } from '../api/types.ts'
import { vendorDeliveryMessage } from '../lib/materialOrders.ts'
import LineShareLink from './LineShareLink.tsx'

type Props = { order: MaterialOrder; place: { name: string; address: string }; beside?: boolean; onAsked: () => void }

function AskVendorLink({ order, place, beside = false, onAsked }: Props) {
  return (
    <LineShareLink
      className={`button button--small ${beside ? 'button--line' : 'button--secondary'}`}
      label={`LINE 問廠商：${order.item}`}
      message={vendorDeliveryMessage(place, order)}
      onShared={onAsked}
    >
      {beside ? '問廠商' : 'LINE 問廠商'}
    </LineShareLink>
  )
}

export default AskVendorLink
