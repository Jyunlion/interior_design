import { useEffect, useRef, useState } from 'react'
import type { NeedInput } from '../api/types.ts'
import { needTitle } from '../lib/needs.ts'
import { revealMessage } from '../lib/reveal.ts'

type Props = { needs: NeedInput[]; onAdd: () => Promise<void>; onSkip: () => void }

function NeedsLeftOutNotice({ needs, onAdd, onSkip }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  async function add() {
    setBusy(true)
    await onAdd()
    setBusy(false)
  }

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>需求調查裡還有 {needs.length} 項沒加進清單，業主會看不到：</p>
      <ul className="need-gate">
        {needs.map((need) => (
          <li key={need.sourceKey}>{needTitle(need)}</li>
        ))}
      </ul>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => void add()}>
          加入再傳
        </button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={onSkip}>
          不加，照樣傳
        </button>
      </div>
    </div>
  )
}

export default NeedsLeftOutNotice
