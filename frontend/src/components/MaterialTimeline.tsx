import type { CSSProperties } from 'react'
import { type MaterialStep, stepDay, todayAt } from '../lib/materialSteps.ts'
import '../styles/material-timeline.css'

function stateOf({ late, done, day }: MaterialStep): string {
  return late ? ' material-step--late' : done ? ' material-step--done' : day ? '' : ' material-step--open'
}

function MaterialTimeline({ steps, today }: { steps: MaterialStep[]; today: string }) {
  return (
    <span className="material-timeline" style={{ '--steps': steps.length, '--today': `${todayAt(steps, today) * 100}%` } as CSSProperties} aria-hidden="true">
      <span className="material-timeline__today">今天</span>
      {steps.map((step) => (
        <span key={step.name} className={`material-step${stateOf(step)}`}>
          <span className="material-step__dot">{step.late ? '!' : step.done ? '✓' : ''}</span>
          <span className="material-step__name">{step.name}</span>
          <strong>{stepDay(step)}</strong>
          {step.late && <span className="material-step__late">{step.late}</span>}
        </span>
      ))}
    </span>
  )
}

export default MaterialTimeline
