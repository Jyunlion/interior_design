import type { PlanEntry } from '../../lib/planPins.ts'
import { kindLabel } from '../../lib/planKinds.ts'
import PlanMark from './PlanMark.tsx'

function PlanFacts({ pin, item, elsewhere = '' }: PlanEntry & { elsewhere?: string }) {
  return (
    <div className="plan-facts">
      <PlanMark kind={pin.kind} number={pin.number} />
      <div className="plan-facts__text">
        <h2 tabIndex={-1}>
          <span className="visually-hidden">{pin.number} 號圖釘：</span>
          {item.title}
        </h2>
        <p className="muted">{[kindLabel(pin.kind), item.space].filter(Boolean).join('・')}</p>
        {item.detail && <p>{item.detail}</p>}
        {elsewhere && <p className="muted">{elsewhere}</p>}
        {item.caution && <p className="notice notice--warning">{item.caution}</p>}
      </div>
    </div>
  )
}

export default PlanFacts
