import ErrorText from './ErrorText.tsx'

function PriceAdjustNotLoaded({ open }: { open: boolean }) {
  return open ? <ErrorText message="調價的畫面沒有下載成功，請確認網路，存好後重新整理再試。" reveal /> : null
}

export default PriceAdjustNotLoaded
