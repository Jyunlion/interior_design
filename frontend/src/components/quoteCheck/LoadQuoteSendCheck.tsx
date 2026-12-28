import { Suspense, useEffect, useEffectEvent, useRef } from 'react'
import { lazyExtra } from '../../lib/lazyExtra.ts'
import { revealMessage } from '../../lib/reveal.ts'
import type { QuoteSendCheckProps } from './QuoteSendCheck.tsx'

function CheckNotLoaded({ onAsking, onSend }: QuoteSendCheckProps) {
  const box = useRef<HTMLDivElement>(null)
  const arrive = useEffectEvent(() => {
    onAsking()
    revealMessage(box.current)
  })
  useEffect(() => arrive(), [])
  return (
    <div ref={box} className="notice notice--warning stack" role="alert">
      <p>送出前的檢查沒有下載成功，所以還沒送出。請確認網路，重新整理後再傳一次。</p>
      <button type="button" className="button button--quiet" onClick={onSend}>
        不檢查，照樣傳
      </button>
    </div>
  )
}

const QuoteSendCheck = lazyExtra<QuoteSendCheckProps>(() => import('./QuoteSendCheck.tsx'), CheckNotLoaded)

function LoadQuoteSendCheck(props: QuoteSendCheckProps) {
  return (
    <Suspense fallback={null}>
      <QuoteSendCheck {...props} />
    </Suspense>
  )
}

export default LoadQuoteSendCheck
