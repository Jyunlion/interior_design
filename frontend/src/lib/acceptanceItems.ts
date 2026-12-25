import type { PunchItem } from '../api/types.ts'

export const isReported = ({ status, reportedFixed }: PunchItem) => status === 'open' && Boolean(reportedFixed)

export function leftToSign(items: PunchItem[]): string {
  const reported = items.filter(isReported).length
  const toFix = items.filter(({ status }) => status === 'open').length - reported
  if (toFix === 0) {
    return `${reported} 項師傅說改好了，等設計師檢查，都通過後可以在這裡簽認驗收。`
  }
  return `還有 ${toFix} 項待改善${reported > 0 ? `，另外 ${reported} 項等設計師檢查` : ''}，全部完成後可以在這裡簽認驗收。`
}
