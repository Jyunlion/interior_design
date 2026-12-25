import type { MaterialOrder } from '../api/types.ts'

function ArrivalDayButton({ order, main = false, onStart }: { order: MaterialOrder; main?: boolean; onStart: () => void }) {
  const text = order.expectedOn ? '改到貨日' : '填到貨日'
  return (
    <button type="button" className={`button button--small ${main ? 'button--primary' : 'button--secondary'}`} aria-label={`${text}：${order.item}`} onClick={onStart}>
      {text}
    </button>
  )
}

export default ArrivalDayButton
