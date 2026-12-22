import { useEffect, useRef } from 'react'
import { revealMessage } from '../lib/reveal.ts'

type Props = { names: string[]; onRemove: () => void; onBack: () => void }

function BlankEstimateNotice({ names, onRemove, onBack }: Props) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>
        還有 {names.length} 項沒填金額：{names.join('、')}。用不到就移除，業主不會看到；移除後再按一次「傳給業主」。
      </p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onRemove}>
          移除沒填的
        </button>
        <button type="button" className="button button--quiet" onClick={onBack}>
          回去填
        </button>
      </div>
    </div>
  )
}

export default BlankEstimateNotice
