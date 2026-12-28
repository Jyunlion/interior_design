import type { MaterialOrder } from '../api/types.ts'
import { askedText, waitsForVendor } from '../lib/vendorAsks.ts'

function VendorAskedNote({ order, today }: { order: MaterialOrder; today: string }) {
  const text = askedText(order, today)
  return text ? <span className={`order-row__asked ${waitsForVendor(order, today) ? 'muted' : 'text-warning'}`}>{text}</span> : null
}

export default VendorAskedNote
