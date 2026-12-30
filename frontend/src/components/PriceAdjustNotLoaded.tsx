import ErrorText from './ErrorText.tsx'
import type { PriceAdjustProps } from './QuotePriceAdjust.tsx'

function PriceAdjustNotLoaded({ open }: PriceAdjustProps) {
  return open ? <ErrorText message="調價的畫面沒有下載成功，請確認網路，存好後重新整理再試。" /> : null
}

export default PriceAdjustNotLoaded
