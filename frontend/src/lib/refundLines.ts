import type { ShareMoneyRefund } from '../api/types.ts'
import { monthDay } from './dateText.ts'
import { formatMoney } from './format.ts'
import { refundHowText } from './settlement.ts'

export function refundedLine(refund: ShareMoneyRefund): string {
  return `已退還 ${formatMoney(refund.amount)}（${monthDay(refund.refundedOn)} ${refundHowText(refund)}）`
}
