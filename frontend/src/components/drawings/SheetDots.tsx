import { memo } from 'react'
import type { SheetDot } from '../../lib/sheetPins.ts'

type Props = { dots: SheetDot[]; selected: number }

const SheetDots = memo(function SheetDots({ dots, selected }: Props) {
  return dots.map(({ key, pinId, kind, x, y, look }) => (
    <span
      key={key}
      className={`sheet-dot sheet-dot--${look} plan-mark--${kind}${pinId === selected ? ' sheet-dot--selected' : ''}`}
      data-dot={key}
      style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
    />
  ))
})

export default SheetDots
