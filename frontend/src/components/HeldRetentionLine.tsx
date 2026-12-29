import type { HeldRetention } from '../api/types.ts'
import { fullDate } from '../lib/dateText.ts'
import Money from './Money.tsx'

function HeldRetentionLine({ held, left, when }: { held: HeldRetention; left: string; when: string }) {
  return (
    <p className="held-retention">
      <span>
        保留款{left}
        <small>
          {held.dueOn ? `${fullDate(held.dueOn)} 起` : `驗收後 ${held.months} 個月`}
          {when}
        </small>
      </span>
      <Money amount={held.amount} />
    </p>
  )
}

export default HeldRetentionLine
