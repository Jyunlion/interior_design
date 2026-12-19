import type { ShareCrewHandoff } from '../api/types.ts'
import { monthDay } from './moneyLineState.ts'

export function handoffTitle(handoff: Pick<ShareCrewHandoff, 'trade' | 'crewName' | 'doneOn'>): string {
  const who = handoff.crewName ? `${handoff.trade}（${handoff.crewName}）` : handoff.trade
  return `上一個工種留言：${who}・${monthDay(handoff.doneOn)}`
}
