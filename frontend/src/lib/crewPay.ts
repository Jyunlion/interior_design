import type { CrewAgreedPaySaved, CrewAssignment, CrewLastPay, CrewPayAck, ShareCrewPay } from '../api/types.ts'
import { formatMoney, formatShortDateTime } from './format.ts'
import { crewGreeting } from './greeting.ts'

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

export type AgreedPayCrew = Pick<CrewAssignment, 'caseName' | 'trade' | 'crewName' | 'startsOn' | 'endsOn'>

export function agreedPayMessage(crew: AgreedPayCrew, amount: number, link = ''): string {
  const days = crew.startsOn === crew.endsOn ? monthDay(crew.startsOn) : `${monthDay(crew.startsOn)}–${monthDay(crew.endsOn)}`
  const text = `${crewGreeting(crew.crewName, '師傅您好')}，${crew.caseName} ${crew.trade.trim()} ${days} 工錢講好 ${formatMoney(amount)}，有問題再跟我說`
  return link ? `${text}\n${link}` : text
}

export type SavedAgreedPay = CrewAgreedPaySaved & { agreedPay: number }

export function hasAgreedPay(saved: CrewAgreedPaySaved | null): saved is SavedAgreedPay {
  return Boolean(saved?.agreedPay)
}

export function agreedPayChanged(before: number | null | undefined, after: number | null): boolean {
  return after !== null && after !== (before ?? null)
}

export type PayAckState = { kind: 'none' } | { kind: 'agreed'; ack: CrewPayAck } | { kind: 'changed'; ack: CrewPayAck }

export function payAckState(agreed: number, ack: CrewPayAck | null | undefined): PayAckState {
  if (!ack) {
    return { kind: 'none' }
  }
  return ack.amount === agreed ? { kind: 'agreed', ack } : { kind: 'changed', ack }
}

export function payAckDay(ack: CrewPayAck): string {
  return formatShortDateTime(ack.at).split(' ')[0]
}

export function designerPayAckLine(agreed: number, ack: CrewPayAck | null | undefined): { text: string; agreed: boolean } | null {
  const state = payAckState(agreed, ack)
  if (state.kind === 'none') {
    return null
  }
  if (state.kind === 'agreed') {
    return { text: `師傅已同意 ${payAckDay(state.ack)}`, agreed: true }
  }
  return { text: `工錢改過，師傅 ${payAckDay(state.ack)} 同意的是 ${formatMoney(state.ack.amount)}，待再確認`, agreed: false }
}
