import type { ReactNode } from 'react'
import { tapeRatio } from '../../lib/format.ts'

type Props = { label: string; filled: number; total: number; marks?: number[]; over?: boolean; children: ReactNode }

function PayoutTape({ label, filled, total, marks = [], over = false, children }: Props) {
  return (
    <div className={`tape payout-tape${over ? ' payout-tape--over' : ''}`}>
      <div className="tape__track" role="img" aria-label={label}>
        <div className="tape__fill" style={{ width: `${tapeRatio(filled, total) * 100}%` }} />
        <div className="tape__ticks" />
        {marks.map((mark, index) => (
          <span key={index} className="tape__mark" style={{ left: `${tapeRatio(mark, total) * 100}%` }} />
        ))}
      </div>
      <div className="payout-tape__legend">{children}</div>
    </div>
  )
}

export default PayoutTape
