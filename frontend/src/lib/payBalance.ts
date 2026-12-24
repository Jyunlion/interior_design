import { formatMoney } from './format.ts'

export type PayBalance = { left: number; over: number }

export function payBalance(agreed: number, charged: number): PayBalance {
  return { left: Math.max(0, agreed - charged), over: Math.max(0, charged - agreed) }
}

export function countedPay({ claimed, direct = 0 }: { claimed: number; direct?: number }): number {
  return claimed + direct
}

export function directText(direct = 0): string {
  return direct > 0 ? `設計師另外記 ${formatMoney(direct)}` : ''
}
