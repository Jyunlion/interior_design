import { type Ref, useState } from 'react'
import { errorMessage } from '../../api/request.ts'
import type { FinishTone } from './CrewDone.tsx'

type Props = { told: string; confirmPlace: Ref<HTMLSpanElement>; onArrive?: () => Promise<void>; finish: FinishTone | null; onFinish: () => void; onIssue: () => void; onClaim?: () => void }

const finishClasses: Record<FinishTone, string> = { main: 'button--primary', second: 'button--secondary', quiet: 'button--secondary' }

function CrewBar({ told, confirmPlace, onArrive, finish, onFinish, onIssue, onClaim }: Props) {
  const [arriving, setArriving] = useState(false)
  const [error, setError] = useState('')

  async function arrive() {
    setArriving(true)
    setError('')
    try {
      await onArrive?.()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setArriving(false)
  }

  return (
    <div className="action-bar crew-bar no-print" role="group" aria-label="現場回報">
      <p className="action-bar__status" role="status">
        {told}
        {error && <span className="text-danger">{error}</span>}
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
        {onArrive && (
          <button type="button" className="button button--primary crew-bar__main" disabled={arriving} onClick={() => void arrive()}>
            我到了
          </button>
        )}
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
