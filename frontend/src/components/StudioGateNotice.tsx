import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { revealMessage } from '../lib/reveal.ts'
import { studioLink } from '../lib/studioProfile.ts'
import type { StudioGate } from '../lib/useStudioGate.ts'
import LoadRetryNotice from './LoadRetryNotice.tsx'

function StudioGateNotice({ gate }: { gate: StudioGate }) {
  const element = useRef<HTMLDivElement>(null)
  const showing = gate.gaps.length > 0

  useEffect(() => {
    if (showing) {
      revealMessage(element.current)
    }
  }, [showing, gate.asked])

  if (gate.failed) {
    return <LoadRetryNotice text="工作室資料沒載入，不確定業主看不看得到聯絡方式和匯款帳號，所以還沒送出。" onRetry={gate.retry} skipLabel="不檢查，照樣傳" onSkip={gate.skipCheck} />
  }
  if (!showing) {
    return null
  }
  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      {gate.gaps.map((gap) => (
        <p key={gap}>{gap}</p>
      ))}
      <div className="button-row button-row--split">
        <Link className="button button--secondary" to={studioLink(window.location.pathname + window.location.search + window.location.hash, gate.kind)}>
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
