import type { Case, Settlement, SettlementRecord } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { formatMoney } from './format.ts'

export type SettlementState = 'none' | 'waiting' | 'confirmed' | 'outdated' | 'reconfirm'

export function settlementState(latest: SettlementRecord | null): SettlementState {
  if (!latest) {
    return 'none'
  }
  if (latest.confirmedAt) {
    return latest.changed ? 'reconfirm' : 'confirmed'
  }
  return latest.changed ? 'outdated' : 'waiting'
}

export function issueLabel(latest: SettlementRecord | null): string {
  const state = settlementState(latest)
  if (state === 'reconfirm' && latest) {
    return `產生第 ${latest.version + 1} 版結算單`
  }
  if (state === 'outdated') {
    return '更新結算單'
  }
  return '產生結算單連結'
}

export function settlementMessage(caseData: Pick<Case, 'name' | 'clientName'>, settlement: Settlement): string {
  const greeting = clientGreeting(caseData)
  const due = settlement.dueNow >= 0 ? `本次尾款 ${formatMoney(settlement.dueNow)}` : `溢收 ${formatMoney(-settlement.dueNow)}`
  const retention = settlement.retentionHeld > 0 ? `（保留款 ${formatMoney(settlement.retentionHeld)} 日後再收）` : ''
  const advance = (settlement.advanceBalance ?? 0) > 0 ? `；另有代墊款 ${formatMoney(settlement.advanceBalance ?? 0)} 待收` : ''
  return `${greeting}，「${caseData.name}」完工結算：工程總價 ${formatMoney(settlement.contractTotal)}，已收 ${formatMoney(settlement.paidTotal)}，${due}${retention}${advance}。明細請看連結，核對無誤後麻煩在頁面上簽名確認：`
}
