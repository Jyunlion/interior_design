import type { Lead } from '../../api/types.ts'
import { prospectSteps, stepsDone } from '../../lib/prospects.ts'

const lookOf = (index: number, done: number) => (index < done ? 'prospect-steps__done' : index === done ? 'prospect-steps__now' : undefined)

export function StepTapeGlance({ lead, mini }: { lead: Lead; mini: boolean }) {
  const done = stepsDone(lead)
  return (
    <div className={`prospect-steps${mini ? ' prospect-steps--mini' : ''}`} role="img" aria-label={`談到：${prospectSteps[done] ?? '已建案'}`}>
      {prospectSteps.map((name, index) => (
        <span key={name} className={lookOf(index, done)}>
          {!mini && name}
        </span>
      ))}
    </div>
  )
}

function StepTape({ lead }: { lead: Lead }) {
  const done = stepsDone(lead)
  return (
    <ol className="prospect-steps" aria-label="談到哪裡">
      {prospectSteps.map((name, index) => (
        <li key={name} className={lookOf(index, done)} aria-current={index === done ? 'step' : undefined}>
          {name}
        </li>
      ))}
    </ol>
  )
}

export default StepTape
