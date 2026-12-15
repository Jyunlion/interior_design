import { formatMoney } from './format.ts'

export function totalDeltaText(delta: number): string {
  if (delta === 0) {
    return '總計和上一版相同'
  }
  return `比上一版${delta > 0 ? '多' : '少'} ${formatMoney(Math.abs(delta))}`
}
