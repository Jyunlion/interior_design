import type { ShareCrew } from '../api/types.ts'

export function doneWarning(crew: Pick<ShareCrew, 'startsOn' | 'punchItems'>, today: string): string {
  const reasons: string[] = []
  if (today < crew.startsOn) {
    reasons.push('還沒到進場日')
  }
  const open = (crew.punchItems ?? []).filter((item) => !item.fixReport).length
  if (open > 0) {
    reasons.push(`還有 ${open} 項缺失待改善`)
  }
  return reasons.length > 0 ? `${reasons.join('，')}，確定要回報完工嗎？` : ''
}
