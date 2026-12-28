import type { MaterialOrder, Selection, SwapCrew } from '../../api/types.ts'
import { shareUrl } from '../../lib/share.ts'
import { pauseMessage, swapCrewLine, swapOrderLine } from '../../lib/selectionSwap.ts'
import LineShareLink from '../LineShareLink.tsx'

type Props = { caseName: string; original: Selection; orders: MaterialOrder[]; crews: SwapCrew[] }

function SwapWarnings({ caseName, original, orders, crews }: Props) {
  if (orders.length + crews.length === 0) {
    return null
  }
  return (
    <section className="notice notice--warning swap-warnings" aria-label="換款前先處理">
      <strong>換款前先處理</strong>
      <ul>
        {orders.map((order) => (
          <li key={`order-${order.id}`}>{swapOrderLine(order)}</li>
        ))}
        {crews.map((crew) => (
          <li key={`crew-${crew.id}`}>
            {swapCrewLine(crew)}
            {crew.state !== 'done' && (
              <LineShareLink
                className="button button--secondary button--small"
                label={`LINE 請師傅先暫停：${[crew.trade, crew.crewName].filter(Boolean).join(' ')}`}
                message={pauseMessage(crew, caseName, original, crew.token ? shareUrl(crew.token) : '')}
              >
                LINE 請師傅先暫停
              </LineShareLink>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default SwapWarnings
