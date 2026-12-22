import type { DesignDateChange, ShareDesignStep } from '../../api/types.ts'
import { clientStepDate } from '../../lib/designSchedule.ts'
import DesignDateChanges from './DesignDateChanges.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/design-schedule.css'

type Props = UpdateProps & { steps: ShareDesignStep[]; changes: DesignDateChange[]; today: string }

function OpenDesignSteps({ token, steps, changes, today, onUpdated }: Props) {
  return (
    <section className="card design-open" aria-labelledby="design-open-title">
      <h2 id="design-open-title">還在進行的設計</h2>
      <DesignDateChanges token={token} changes={changes} onUpdated={onUpdated} />
      <ul>
        {steps.map((step, index) => (
          <li key={`${index}-${step.name}`}>
            <span className="design-open__name">{step.name}</span>
            <span className="design-progress__date">{clientStepDate(step, today)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default OpenDesignSteps
