import type { CoverHold } from '../api/types.ts'

export const coverHoldTitle = '先別蓋上去，等設計師通知'

export function coverHoldText(hold: CoverHold): string {
  return `${hold.trade}還沒拍照：${hold.names.join('、')}`
}

export function coverHoldLine(holds: CoverHold[] | undefined): string {
  return holds?.length ? `先別蓋上去，等我通知。${holds.map(coverHoldText).join('；')}` : ''
}
