import { useEffect, useRef } from 'react'
import type { ExclusionConflict } from '../lib/exclusionConflicts.ts'
import { revealMessage } from '../lib/reveal.ts'

type Props = { conflicts: ExclusionConflict[]; onBack: () => void; onSkip: () => void }

function ExclusionGateNotice({ conflicts, onBack, onSkip }: Props) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      {conflicts.map(({ exclusion, item }) => (
        <p key={exclusion}>
          「不含這些」寫了「{exclusion}」，報價裡卻有「{item}」
        </p>
      ))}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onBack}>
          回去改
        </button>
        <button type="button" className="button button--quiet" onClick={onSkip}>
          照樣傳
        </button>
      </div>
    </div>
  )
}

export default ExclusionGateNotice
