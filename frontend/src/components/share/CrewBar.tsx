import type { Ref } from 'react'
import type { FinishTone } from './CrewDone.tsx'

type Props = { told: string; confirmPlace: Ref<HTMLSpanElement>; finish: FinishTone | null; onFinish: () => void; onIssue: () => void; onClaim?: () => void }

const finishClasses: Record<FinishTone, string> = { main: 'button--primary', second: 'button--secondary', quiet: 'button--secondary' }

function CrewBar({ told, confirmPlace, finish, onFinish, onIssue, onClaim }: Props) {
  return (
    <div className="action-bar crew-bar no-print" role="group" aria-label="現場回報">
      <p className="action-bar__status" role="status">
        {told}
      </p>
      <div className="action-bar__inner">
        {onClaim && (
          <button type="button" className="button button--secondary" onClick={onClaim}>
            請款
          </button>
        )}
        <button type="button" className="button button--secondary" onClick={onIssue}>
          回報問題
        </button>
        {finish && (
          <button type="button" className={`button ${finishClasses[finish]} crew-bar__main`} onClick={onFinish}>
            {finish === 'quiet' ? '回報完工' : '做完了，回報完工'}
          </button>
        )}
        <span ref={confirmPlace} className="crew-bar__confirm" />
      </div>
    </div>
  )
}

export default CrewBar
