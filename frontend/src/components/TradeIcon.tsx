import { tradeLook } from '../lib/tradeIcons.ts'
import '../styles/trade-icon.css'

type Props = { trade: string; size?: 'small' | 'large' }

function TradeIcon({ trade, size }: Props) {
  const { shape, tint, ink, path } = tradeLook(trade)
  return (
    <span className={`trade-icon${size ? ` trade-icon--${size}` : ''}`} style={{ background: tint, color: ink }} data-shape={shape} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={path} />
      </svg>
    </span>
  )
}

export default TradeIcon
