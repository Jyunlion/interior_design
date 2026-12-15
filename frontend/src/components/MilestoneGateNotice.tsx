import { useEffect, useRef } from 'react'
import { revealMessage } from '../lib/reveal.ts'

type Props = { onSet: () => void; onSkip: () => void }

function MilestoneGateNotice({ onSet, onSkip }: Props) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>還沒設付款分期，業主看不到分幾期</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onSet}>
          先設分期
        </button>
        <button type="button" className="button button--quiet" onClick={onSkip}>
          照樣傳
        </button>
      </div>
    </div>
  )
}

export default MilestoneGateNotice
