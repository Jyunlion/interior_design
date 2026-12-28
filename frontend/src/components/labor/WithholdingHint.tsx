import type { Payable, SameDayPayments } from '../../api/types.ts'
import { formatNearDate, todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import { mayNeedWithholding } from '../../lib/laborReceipts.ts'

type Props = { items: Pick<Payable, 'payee' | 'amount' | 'mayWithhold' | 'sameDay'>[]; short?: boolean }

function sameDayText(payee: string, { payOn, count, total, nameOnly }: SameDayPayments, short: boolean): string {
  const together = `${payOn === todayInTaipei() ? '今天' : formatNearDate(payOn)}給${payee}、沒開發票的合計 ${unbrokenMoney(total)}（${count} 筆${nameOnly ? '，只看名字算成同一位' : ''}）`
  return short
    ? `${together}。扣繳看每次給付；同一次付款拆開轉的，先問記帳士`
    : `${together}，每筆都不到 2 萬。扣繳和補充保險費看每次給付的金額，不是看一天的合計；如果是同一次付款拆開轉，付款前先問記帳士。`
}

function WithholdingHint({ items, short = false }: Props) {
  if (mayNeedWithholding(items)) {
    return (
      <p className="hint">
        {short
          ? '付款前先問記帳士：2 萬以上可能要扣繳'
          : '沒開發票、一次付 2 萬以上，可能要先扣所得稅或補充保險費，付款前先問記帳士。要扣就付扣完的金額，這裡照記原本的金額。'}
      </p>
    )
  }
  const reached = items.find(({ sameDay }) => sameDay)
  return reached?.sameDay ? <p className="hint">{sameDayText(reached.payee, reached.sameDay, short)}</p> : null
}

export default WithholdingHint
