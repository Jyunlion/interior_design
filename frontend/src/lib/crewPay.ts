import type { ShareCrewPay } from '../api/types.ts'
import { formatMoney } from './format.ts'

export function crewPayRemaining(pay: ShareCrewPay): number {
  return Math.max(0, pay.agreed - pay.claimed)
}

export function crewPayLine(pay: ShareCrewPay): string {
  return `議定 ${formatMoney(pay.agreed)}、已請 ${formatMoney(pay.claimed)}、還可請 ${formatMoney(crewPayRemaining(pay))}`
}

export function claimOverAgreed(pay: ShareCrewPay | null | undefined, amount: number | null): string {
  if (!pay || amount === null || amount <= crewPayRemaining(pay)) {
    return ''
  }
  return `這筆比還可請的 ${formatMoney(crewPayRemaining(pay))} 多，確定的話照樣送出，設計師會再跟您核對。`
}

export function designerPayLine(agreed: number, claimed: number): { text: string; over: boolean } {
  const over = claimed > agreed
  const rest = over ? `超過 ${formatMoney(claimed - agreed)}` : `還可請 ${formatMoney(agreed - claimed)}`
  return { text: `議定工錢 ${formatMoney(agreed)}・師傅已請 ${formatMoney(claimed)}・${rest}`, over }
}
