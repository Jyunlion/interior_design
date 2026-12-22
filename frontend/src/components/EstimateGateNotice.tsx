import { useEffect, useRef } from 'react'
import type { EstimateComparison } from '../lib/estimateCompare.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { revealMessage } from '../lib/reveal.ts'

type Props = { comparison: EstimateComparison; explained: boolean; onBack: () => void; onSkip: () => void }

function EstimateGateNotice({ comparison, explained, onBack, onSkip }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const { over, range, version, seenByClient } = comparison

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>
        這份報價比第 {version} 版概算的最高 {unbrokenMoney(range.high)} 還多 {unbrokenMoney(over)}
        {seenByClient ? '，業主看過那份概算' : ''}。{explained ? '照樣傳的話，LINE 訊息會先寫好差多少，可以再改。' : '傳之前先想好怎麼說明，或調整項目。'}
      </p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onBack}>
          回去看差在哪
        </button>
        <button type="button" className="button button--quiet" onClick={onSkip}>
          照樣傳
        </button>
      </div>
    </div>
  )
}

export default EstimateGateNotice
