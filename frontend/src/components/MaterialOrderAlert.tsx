import type { MaterialOrder } from '../api/types.ts'
import { materialOrderAlert } from '../lib/materialOrders.ts'

function MaterialOrderAlert({ order, today, className = 'text-danger' }: { order: MaterialOrder; today: string; className?: string }) {
  const alert = materialOrderAlert(order, today)
  return alert ? <span className={className}>{alert}</span> : null
}

export default MaterialOrderAlert
