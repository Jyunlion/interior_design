import type { CrewLastPay, ShareCrewPay } from '../api/types.ts'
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

export type LastPayHint = { text: string; prefill: number | null }

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function contactLastPayLine(last: CrewLastPay): string {
  return `上次議定 ${formatMoney(last.amount)}（${last.caseName} ${monthDay(last.startsOn)}）`
}

export function lastPayHint(last: CrewLastPay | null, trade: string): LastPayHint | null {
  if (!last) {
    return null
  }
  const where = `${last.caseName} ${monthDay(last.startsOn)}`
  if (last.trade.trim() === trade.trim()) {
    return { text: `上次 ${formatMoney(last.amount)}（${where}），已帶入，可以改`, prefill: last.amount }
  }
  return { text: `上次做${last.trade.trim()} ${formatMoney(last.amount)}（${where}），工種不同沒帶入`, prefill: null }
}

export type PayField = { text: string; auto: boolean }

export function applyLastPay(field: PayField, hint: LastPayHint | null): PayField {
  if (field.text.trim() && !field.auto) {
    return field
  }
  const prefill = hint?.prefill ?? null
  return prefill === null ? { text: '', auto: false } : { text: String(prefill), auto: true }
}
