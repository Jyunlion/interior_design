import type { MaterialOrder } from '../api/types.ts'
import { vendorDeliveryMessage } from '../lib/materialOrders.ts'
import LineShareLink from './LineShareLink.tsx'

type Props = { order: MaterialOrder; place: { name: string; address: string }; beside?: boolean }

function AskVendorLink({ order, place, beside = false }: Props) {
  return (
    <LineShareLink
      className={`button button--small ${beside ? 'button--line' : 'button--secondary'}`}
      label={`LINE 問廠商：${order.item}`}
      message={vendorDeliveryMessage(place, order)}
    >
      {beside ? '問廠商' : 'LINE 問廠商'}
    </LineShareLink>
  )
}

export default AskVendorLink
