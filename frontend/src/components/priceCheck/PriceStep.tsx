import { unbrokenMoney } from '../../lib/format.ts'

function PriceStep({ label, from, to, blank }: { label: string; from: number; to: number; blank: string }) {
  return (
    <span className="price-step">
      <span className="muted">
        {label} {from > 0 ? unbrokenMoney(from) : blank}
      </span>
      <span aria-hidden="true"> → </span>
      <span className="visually-hidden">改成</span>
      <strong>{to > 0 ? unbrokenMoney(to) : blank}</strong>
    </span>
  )
}

export default PriceStep
