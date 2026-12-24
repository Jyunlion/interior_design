import { load, store } from './localDrafts.ts'
import type { TradeGroup } from './punch.ts'

type Sent = Record<string, { ids: number[]; at: string }>

const keyOf = (caseId: number) => `punchSent:${caseId}`

export function sentPunch(caseId: number): Sent {
  return load<Sent>(keyOf(caseId), () => true) ?? {}
}

export function rememberPunchSent(caseId: number, { tradeKey, items }: TradeGroup, now = new Date()): Sent {
  const sent = { ...sentPunch(caseId), [tradeKey]: { ids: items.map(({ id }) => id), at: now.toISOString() } }
  store(keyOf(caseId), sent)
  return sent
}

export function alreadySent(sent: Sent, { tradeKey, items }: TradeGroup): boolean {
  const last = sent[tradeKey]
  return last !== undefined && items.every(({ id, recheck }) => last.ids.includes(id) && (!recheck || recheck.at <= last.at))
}
