import { useEffect, useRef } from 'react'
import { unbrokenMoney } from '../lib/format.ts'
import { revealMessage } from '../lib/reveal.ts'

type Props = { agreed: number; onApply: () => void; onSkip: () => void }

function DesignCreditGateNotice({ agreed, onApply, onSkip }: Props) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>委託單約定可折抵設計費 {unbrokenMoney(agreed)}，這份報價還沒折抵。照樣傳的話，業主頁會註明還沒折抵。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onApply}>
          折抵設計費
        </button>
        <button type="button" className="button button--quiet" onClick={onSkip}>
          照樣傳
        </button>
      </div>
    </div>
  )
}

export default DesignCreditGateNotice
