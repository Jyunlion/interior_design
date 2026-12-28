import type { Payable } from '../../api/types.ts'
import { mayNeedWithholding } from '../../lib/laborReceipts.ts'

type Props = { items: Pick<Payable, 'amount' | 'mayWithhold'>[]; short?: boolean }

function WithholdingHint({ items, short = false }: Props) {
  if (!mayNeedWithholding(items)) {
    return null
  }
  return (
    <p className="hint">
      {short
        ? '付款前先問記帳士：2 萬以上可能要扣繳'
        : '沒開發票、一次付 2 萬以上，可能要先扣所得稅或補充保險費，付款前先問記帳士。要扣就付扣完的金額，這裡照記原本的金額。'}
    </p>
  )
}

export default WithholdingHint
