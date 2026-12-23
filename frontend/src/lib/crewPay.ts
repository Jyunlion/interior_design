import type { CrewAgreedPaySaved, CrewAssignment, CrewLastPay, CrewPayAck, ShareCrew, ShareCrewPay } from '../api/types.ts'
import { formatMoney, formatShortDateTime } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { payBalance } from './payBalance.ts'
import { tradeKey } from './tradeKey.ts'
import { crewOrderWaiting, pendingWorkOrders, workOrderMessageLine } from './workOrders.ts'

export function crewPayRemaining(pay: ShareCrewPay): number {
  return payBalance(pay.agreed, pay.claimed).left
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
  const { left, over } = payBalance(agreed, claimed)
  const rest = over > 0 ? `超過 ${formatMoney(over)}` : `還可請 ${formatMoney(left)}`
  return { text: `議定工錢 ${formatMoney(agreed)}・師傅已請 ${formatMoney(claimed)}・${rest}`, over: over > 0 }
}

export type PayTerms = { amount: number; perDay: boolean }

export function payTermsOf(crew: { agreedPay: number | null; dayRate?: number | null }): PayTerms | null {
  if (crew.dayRate) {
    return { amount: crew.dayRate, perDay: true }
  }
  return crew.agreedPay ? { amount: crew.agreedPay, perDay: false } : null
}

export function payTermsText(terms: PayTerms): string {
  return terms.perDay ? `點工每工 ${formatMoney(terms.amount)}` : formatMoney(terms.amount)
}

function sameTerms(a: PayTerms, b: PayTerms): boolean {
  return a.amount === b.amount && a.perDay === b.perDay
}

function ackTerms(ack: CrewPayAck): PayTerms {
  return { amount: ack.amount, perDay: Boolean(ack.perDay) }
}

function lastTerms(last: CrewLastPay): PayTerms {
  return { amount: last.amount, perDay: Boolean(last.perDay) }
}

export type LastPayHint = { text: string; prefill: number | null }

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function contactLastPayLine(last: CrewLastPay): string {
  const terms = lastTerms(last)
  return `上次${terms.perDay ? '' : '議定 '}${payTermsText(terms)}（${last.caseName} ${monthDay(last.startsOn)}）`
}

export function lastPayHint(last: CrewLastPay | null, trade: string, byDay = false): LastPayHint | null {
  if (!last) {
    return null
  }
  const where = `${last.caseName} ${monthDay(last.startsOn)}`
  const terms = lastTerms(last)
  const what = payTermsText(terms)
  if (tradeKey(last.trade) !== tradeKey(trade)) {
    return { text: `上次做${last.trade.trim()} ${what}（${where}），工種不同沒帶入`, prefill: null }
  }
  if (terms.perDay !== byDay) {
    return last.fromPriceQuote ? { text: `這案採用的師傅報價 ${what}，算法不同沒帶入`, prefill: null } : { text: `上次${terms.perDay ? '' : '包工 '}${what}（${where}），算法不同沒帶入`, prefill: null }
  }
  if (last.fromPriceQuote) {
    return { text: `這案採用的師傅報價 ${what}（${monthDay(last.startsOn)} 報），已帶入，可以改`, prefill: last.amount }
  }
  return { text: `上次 ${what}（${where}），已帶入，可以改`, prefill: last.amount }
}

export function lastPayPerDay(last: CrewLastPay | null, trade: string): boolean {
  return Boolean(last?.perDay) && last !== null && tradeKey(last.trade) === tradeKey(trade)
}

export type PayField = { text: string; auto: boolean }

export function applyLastPay(field: PayField, hint: LastPayHint | null): PayField {
  if (field.text.trim() && !field.auto) {
    return field
  }
  const prefill = hint?.prefill ?? null
  return prefill === null ? { text: '', auto: false } : { text: String(prefill), auto: true }
}

type PaidCrew = Pick<CrewAssignment, 'agreedPay' | 'dayRate' | 'payAck' | 'workOrders'>

export function payUnconfirmed(crew: PaidCrew): boolean {
  if (pendingWorkOrders(crew.workOrders).length > 0) {
    return true
  }
  const terms = payTermsOf(crew)
  return terms !== null && payAckState(terms, crew.payAck).kind !== 'agreed'
}

export function payMessageLine(crew: PaidCrew, linked = true): string {
  const pending = pendingWorkOrders(crew.workOrders)
  if (pending.length > 0) {
    return workOrderMessageLine(pending, linked)
  }
  const terms = payTermsOf(crew)
  return terms ? `工錢：${payTermsText(terms)}${linked && payUnconfirmed(crew) ? '，沒問題請在連結按「工錢我同意」' : '（已講好）'}` : ''
}

export type AgreedPayCrew = Pick<CrewAssignment, 'caseName' | 'trade' | 'crewName' | 'startsOn' | 'endsOn'>

export function agreedPayMessage(crew: AgreedPayCrew, terms: PayTerms, link = ''): string {
  const days = crew.startsOn === crew.endsOn ? monthDay(crew.startsOn) : `${monthDay(crew.startsOn)}–${monthDay(crew.endsOn)}`
  const text = `${crewGreeting(crew.crewName, '師傅您好')}，${crew.caseName} ${crew.trade.trim()} ${days} 工錢講好 ${payTermsText(terms)}，有問題再跟我說`
  return link ? `${text}\n${link}` : text
}

export type SavedAgreedPay = CrewAgreedPaySaved

export function hasAgreedPay(saved: CrewAgreedPaySaved | null): saved is SavedAgreedPay {
  return saved !== null && payTermsOf(saved) !== null
}

export function payTermsChanged(before: PayTerms | null, after: PayTerms | null): boolean {
  return after !== null && (before === null || !sameTerms(before, after))
}

export type PayAckState = { kind: 'none' } | { kind: 'agreed'; ack: CrewPayAck } | { kind: 'changed'; ack: CrewPayAck }

export function payAckState(terms: PayTerms, ack: CrewPayAck | null | undefined): PayAckState {
  if (!ack) {
    return { kind: 'none' }
  }
  return sameTerms(ackTerms(ack), terms) ? { kind: 'agreed', ack } : { kind: 'changed', ack }
}

export function ackedPayText(ack: CrewPayAck): string {
  return payTermsText(ackTerms(ack))
}

export function payAckDay(ack: CrewPayAck): string {
  return formatShortDateTime(ack.at).split(' ')[0]
}

export function designerPayAckLine(terms: PayTerms, ack: CrewPayAck | null | undefined): { text: string; agreed: boolean } | null {
  const state = payAckState(terms, ack)
  if (state.kind === 'none') {
    return null
  }
  if (state.kind === 'agreed') {
    return { text: `師傅已同意 ${payAckDay(state.ack)}`, agreed: true }
  }
  return { text: `工錢改過，師傅 ${payAckDay(state.ack)} 同意的是 ${ackedPayText(state.ack)}，待再確認`, agreed: false }
}

export function crewPayTerms(crew: Pick<ShareCrew, 'pay' | 'labor'>): { terms: PayTerms; ack: CrewPayAck | null | undefined } | null {
  if (crew.labor) {
    return { terms: { amount: crew.labor.dayRate, perDay: true }, ack: crew.labor.ack }
  }
  return crew.pay ? { terms: { amount: crew.pay.agreed, perDay: false }, ack: crew.pay.ack } : null
}

export function crewPayAckPending(crew: Pick<ShareCrew, 'pay' | 'labor' | 'workOrders'>): boolean {
  if (crew.workOrders?.length) {
    return crewOrderWaiting(crew.workOrders)
  }
  const current = crewPayTerms(crew)
  return current !== null && payAckState(current.terms, current.ack).kind !== 'agreed'
}
