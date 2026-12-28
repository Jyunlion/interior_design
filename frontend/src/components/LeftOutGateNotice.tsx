import { useEffect, useRef } from 'react'
import { revealMessage } from '../lib/reveal.ts'

type Props = { lines: string[]; onBack: () => void; onSend: () => void }

function LeftOutGateNotice({ lines, onBack, onSend }: Props) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>試算時沒放進報價的，業主會在「不含這些」看到：</p>
      <ul className="exclusions__asked">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onBack}>
          回去改
        </button>
        <button type="button" className="button button--quiet" onClick={onSend}>
          照這樣傳
        </button>
      </div>
    </div>
  )
}

export default LeftOutGateNotice
