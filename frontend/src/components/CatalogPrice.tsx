import Money from './Money.tsx'

function CatalogPrice({ amount }: { amount: number }) {
  return amount > 0 ? <Money amount={amount} /> : <span className="muted">未定價</span>
}

export default CatalogPrice
