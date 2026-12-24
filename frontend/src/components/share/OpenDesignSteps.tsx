import type { ShareDesignStep } from '../../api/types.ts'
import { clientStepDate, openDesignAnchor } from '../../lib/designSchedule.ts'
import ShareFold from './ShareFold.tsx'
import '../../styles/design-schedule.css'

function OpenDesignSteps({ steps, today }: { steps: ShareDesignStep[]; today: string }) {
  return (
    <ShareFold id={openDesignAnchor} title="還在進行的設計" meta={`${steps.length} 項`}>
      <ul className="design-open">
        {steps.map((step, index) => (
          <li key={`${index}-${step.name}`}>
            <span className="design-open__name">{step.name}</span>
            <span className="design-progress__date">{clientStepDate(step, today)}</span>
          </li>
        ))}
      </ul>
    </ShareFold>
  )
}

export default OpenDesignSteps
