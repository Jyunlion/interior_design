import { formatDay } from './dateText.ts'

export const orderFirst = '要先訂貨，麻煩您先選這項'

export function decideText(by: string, today: string): string {
  return by < today ? orderFirst : `最好在 ${formatDay(by)}前決定`
}
