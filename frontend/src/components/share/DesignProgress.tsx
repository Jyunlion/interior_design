import type { ShareDesignStep } from '../../api/types.ts'
import { clientStepDate, currentStepIndex, designProgressAnchor } from '../../lib/designSchedule.ts'
import ShareFold from './ShareFold.tsx'
import '../../styles/design-schedule.css'

type Props = { steps: ShareDesignStep[]; today: string }

function DesignProgress({ steps, today }: Props) {
  const current = currentStepIndex(steps)
  return (
    <ShareFold id={designProgressAnchor} title="設計進度" meta={current < 0 ? '設計都完成了，接著準備開工' : `目前：${steps[current].name}`} className="design-progress">
      <ol className="design-progress__steps">
        {steps.map((step, index) => (
          <li
            key={`${index}-${step.name}`}
            className={`design-progress__step${step.done ? ' design-progress__step--done' : ''}${index === current ? ' design-progress__step--current' : ''}`}
            aria-current={index === current ? 'step' : undefined}
          >
            <span className="design-progress__name">{step.name}</span>
            <span className="design-progress__date">{clientStepDate(step, today)}</span>
          </li>
        ))}
      </ol>
    </ShareFold>
  )
}

export default DesignProgress
