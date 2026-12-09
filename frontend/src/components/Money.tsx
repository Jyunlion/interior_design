import { formatMoney } from '../lib/format.ts'

function Money({ amount, className }: { amount: number; className?: string }) {
  return <span className={['money', className].filter(Boolean).join(' ')}>{formatMoney(amount)}</span>
}

export default Money
