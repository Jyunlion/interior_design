import type { MaterialOrder } from '../api/types.ts'
import { orderSelectionNote } from '../lib/selectionOrders.ts'

function OrderSelectionNote({ order }: { order: Pick<MaterialOrder, 'selectionState' | 'selectionNow'> }) {
  const note = orderSelectionNote(order)
  return note ? <span className="text-danger">{note}</span> : null
}

export default OrderSelectionNote
