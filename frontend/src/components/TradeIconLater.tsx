import { lazy, Suspense } from 'react'
import '../styles/trade-icon.css'

type Props = { trade: string }

function Blank() {
  return <span className="trade-icon trade-icon--small" aria-hidden="true" />
}

const TradeIcon = lazy(() => import('./TradeIcon.tsx').catch(() => ({ default: Blank })))

function TradeIconLater({ trade }: Props) {
  return (
    <Suspense fallback={<Blank />}>
      <TradeIcon trade={trade} size="small" />
    </Suspense>
  )
}

export default TradeIconLater
