import { useEffect, useRef } from 'react'
import { revealMessage } from '../lib/reveal.ts'

type Props = { text: string; onRetry: () => void; skipLabel?: string; onSkip?: () => void }

function LoadRetryNotice({ text, onRetry, skipLabel, onSkip }: Props) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>{text}</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onRetry}>
          再試一次
        </button>
        {onSkip && (
          <button type="button" className="button button--quiet" onClick={onSkip}>
            {skipLabel}
          </button>
        )}
      </div>
    </div>
  )
}

export default LoadRetryNotice
