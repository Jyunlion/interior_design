import type { Case } from '../api/types.ts'
import { formatMoney } from './format.ts'

export const followUpDays = 3

export type CaseFlag = { label: string; tone: 'danger' | 'attention' | 'info' }

export function caseFlags(c: Case): CaseFlag[] {
  const flags: CaseFlag[] = []
  const { summary } = c
  if (summary.overduePaymentsCount > 0) {
    flags.push({ label: `逾期未付 ${summary.overduePaymentsCount} 筆`, tone: 'danger' })
  }
  if (summary.pendingChangeTotal !== 0) {
    const waiting = summary.changeWaitingDays !== null && summary.changeWaitingDays >= followUpDays ? `，已 ${summary.changeWaitingDays} 天` : ''
    flags.push({ label: `變更單待簽 ${formatMoney(summary.pendingChangeTotal)}${waiting}`, tone: 'attention' })
  }
  if (summary.quoteWaitingDays !== null && summary.quoteWaitingDays >= followUpDays) {
    flags.push({ label: `報價送出 ${summary.quoteWaitingDays} 天未確認`, tone: 'attention' })
  }
  if (summary.changeOrderWarning) {
    flags.push({ label: '追加減超過 20%', tone: 'attention' })
  }
  if (summary.openPunchItems > 0) {
    flags.push({ label: `驗收缺失 ${summary.openPunchItems} 項`, tone: 'attention' })
  }
  if (c.warranty?.status === 'expiring') {
    flags.push({ label: c.warranty.daysLeft === 0 ? '保固今天到期' : `保固 ${c.warranty.daysLeft} 天後到期`, tone: 'attention' })
  }
  if (c.needsPermit) {
    flags.push({ label: '需室內裝修許可', tone: 'info' })
  }
  return flags
}

export function needsAttention(c: Case): boolean {
  return caseFlags(c).some((flag) => flag.tone !== 'info')
}

export function matchesQuery(c: Case, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  return [c.name, c.clientName, c.address, c.clientPhone].some((field) => field.toLowerCase().includes(needle))
}

export type CaseStage = 'quoting' | 'building' | 'done'

export const caseStages: { key: CaseStage | 'all'; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'quoting', label: '報價中' },
  { key: 'building', label: '施工中' },
  { key: 'done', label: '已完工' },
]

export function caseStage(c: Case): CaseStage {
  if (c.acceptedAt) {
    return 'done'
  }
  return c.summary.confirmedQuoteTotal > 0 ? 'building' : 'quoting'
}
