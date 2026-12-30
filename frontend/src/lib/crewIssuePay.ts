import type { CrewIssuePayOffer } from '../api/types.ts'
import { formatMoney } from './format.ts'

export function offeredPay({ agreedPay, added }: CrewIssuePayOffer): number {
  return Math.max(agreedPay + added, 1)
}

function changeText(difference: number): string {
  return `${difference < 0 ? '減' : '加'} ${formatMoney(Math.abs(difference))}`
}

export function payOfferText({ agreedPay, added, included }: CrewIssuePayOffer): string {
  const before = `原本 ${formatMoney(agreedPay)}`
  if (included && added < 0) {
    return `${before} 含這筆追加 ${formatMoney(included)}，業主沒同意，${changeText(added)}`
  }
  if (included) {
    return `${before} 已含這筆追加 ${formatMoney(included)}，照變更單的成本再${changeText(added)}`
  }
  return added === 0 ? `${before}，變更單沒填這個工種的成本，要加多少自己填` : `${before}，照變更單的成本${changeText(added)}`
}

export function newPayText(before: number, after: number): string {
  return `工錢${changeText(after - before)}，議定工錢改為 ${formatMoney(after)}，請在連結裡確認。`
}
