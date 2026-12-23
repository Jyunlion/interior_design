import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { revealMessage } from '../lib/reveal.ts'
import { studioLink } from '../lib/studioProfile.ts'
import type { StudioGate } from '../lib/useStudioGate.ts'

function StudioGateNotice({ gate }: { gate: StudioGate }) {
  const element = useRef<HTMLDivElement>(null)
  const showing = gate.gaps.length > 0

  useEffect(() => {
    if (showing) {
      revealMessage(element.current)
    }
  }, [showing])

  if (!showing) {
    return null
  }
  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      {gate.gaps.map((gap) => (
        <p key={gap}>{gap}</p>
      ))}
      <div className="button-row button-row--split">
        <Link className="button button--secondary" to={studioLink(window.location.pathname + window.location.search + window.location.hash)}>
          填工作室資料
        </Link>
        <button type="button" className="button button--quiet" onClick={gate.skip}>
          先不填，照樣傳
        </button>
      </div>
    </div>
  )
}

export default StudioGateNotice
