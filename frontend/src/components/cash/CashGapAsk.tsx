import { Suspense, useState } from 'react'
import { lazyExtra } from '../../lib/lazyExtra.ts'
import ErrorText from '../ErrorText.tsx'
import type { CaseCashGapProps } from './CaseCashGapCard.tsx'

function CashGapNotLoaded() {
  return <ErrorText message="墊款試算沒有下載成功，請確認網路，存好後重新整理再試。" />
}

const CaseCashGapCard = lazyExtra<CaseCashGapProps>(() => import('./CaseCashGapCard.tsx'), CashGapNotLoaded)

function CashGapAsk(props: CaseCashGapProps) {
  const [open, setOpen] = useState(false)
  if (!open) {
    return (
      <button type="button" className="button button--secondary button--block" onClick={() => setOpen(true)}>
        這份分期會不會要我先墊錢？
      </button>
    )
  }
  return (
    <Suspense fallback={<p className="muted">載入中…</p>}>
      <CaseCashGapCard {...props} />
    </Suspense>
  )
}

export default CashGapAsk
