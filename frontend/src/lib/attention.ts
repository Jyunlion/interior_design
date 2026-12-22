import type { Case, CaseSummary } from '../api/types.ts'
import type { CaseTabKey, MoneyView, QuoteView, SiteView } from './caseTabs.ts'
import { otherOpenCrewIssues } from './crewIssues.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { finishOverdueDays } from './plannedDates.ts'
import { formatDay } from './schedule.ts'
import { overpaymentLabel } from './settlement.ts'

export const followUpDays = 3

export type CaseFlag = { label: string; tone: 'danger' | 'attention' | 'info' }

export function caseFlags(c: Case, today = todayInTaipei()): CaseFlag[] {
  const flags: CaseFlag[] = []
  const { summary } = c
  if (summary.waitingCrewIssues) {
    flags.push({ label: `師傅停下來等你回覆 ${summary.waitingCrewIssues} 件`, tone: 'danger' })
  }
  if (summary.crewChangeDrafts?.length) {
    flags.push({ label: '變更單草稿還沒傳，師傅停工中', tone: 'danger' })
  }
  if (summary.crewResultsToTell?.length) {
    flags.push({ label: '業主回覆了，還沒告訴師傅', tone: 'attention' })
  }
  if (summary.clientTodos) {
    const overdue = summary.overdueClientTodos ? `，${summary.overdueClientTodos} 項逾期` : ''
    flags.push({ label: `等業主 ${summary.clientTodos} 項${overdue}`, tone: summary.overdueClientTodos ? 'danger' : 'info' })
  }
  if (summary.paymentOverdueDays) {
    const count = (summary.paymentOverdueCount ?? 0) > 1 ? `（${summary.paymentOverdueCount} 筆）` : ''
    flags.push({ label: `請款逾期 ${summary.paymentOverdueDays} 天${count}`, tone: 'danger' })
  }
  if (summary.changeReplyOverdue) {
    flags.push({ label: `變更單超過回覆期限 ${summary.changeReplyOverdue} 張`, tone: 'danger' })
  }
  const expiresIn = summary.quoteExpiresInDays
  if (expiresIn !== undefined && expiresIn !== null) {
    flags.push({ label: expiryLabel('報價', expiresIn), tone: 'attention' })
  }
  if (summary.clientRemindsDue) {
    flags.push({ label: `該提醒業主（${summary.clientRemindsDue} 份）`, tone: 'attention' })
  }
  if (summary.pendingTransferReports || summary.overdueTransferReported) {
    flags.push({ label: '業主已回報匯款，待確認', tone: 'attention' })
  }
  if (summary.retentionDue) {
    flags.push({ label: summary.retentionDue > 1 ? `保留款可以請款了（${summary.retentionDue} 筆）` : '保留款可以請款了', tone: 'attention' })
  }
  if (summary.billingReady) {
    flags.push({ label: summary.billingReady > 1 ? `可以請款（${summary.billingReady} 期）` : '可以請款', tone: 'attention' })
  }
  if (summary.pendingChangeTotal !== 0) {
    const late = summary.changeWaitingDays !== null && summary.changeWaitingDays >= followUpDays
    const waiting = late ? `，已 ${summary.changeWaitingDays} 天` : ''
    const read = summary.changeOpened ? '，業主已讀' : late ? '，業主還沒開' : ''
    flags.push({ label: `變更單待簽 ${formatMoney(summary.pendingChangeTotal)}${waiting}${read}`, tone: 'attention' })
  }
  if (summary.quoteWaitingDays !== null && summary.quoteWaitingDays >= followUpDays) {
    const read = summary.quoteOpened ? '，業主已讀' : '，業主還沒開'
    flags.push({ label: `報價送出 ${summary.quoteWaitingDays} 天未確認${read}`, tone: 'attention' })
  } else if (summary.quoteOpened) {
    flags.push({ label: '報價已讀未確認', tone: 'info' })
  }
  if (summary.changeOrderWarning) {
    flags.push({ label: '追加減超過 20%', tone: 'attention' })
  }
  if (summary.openClientRequests) {
    flags.push({ label: `業主提問或調整 ${summary.openClientRequests} 項`, tone: 'attention' })
  }
  if (summary.appointmentRequests) {
    flags.push({ label: `業主想改到場時間 ${summary.appointmentRequests} 個`, tone: 'attention' })
  }
  if (otherOpenCrewIssues(summary) > 0) {
    flags.push({ label: `師傅回報現場問題 ${otherOpenCrewIssues(summary)} 件`, tone: 'attention' })
  }
  if (summary.openCrewRequests) {
    flags.push({ label: `師傅要的東西 ${summary.openCrewRequests} 項`, tone: 'attention' })
  }
  if (summary.clientItemsDue) {
    flags.push({ label: `業主自備品 ${summary.clientItemsDue} 項快到期`, tone: 'attention' })
  }
  if (summary.materialOrdersOverdue) {
    flags.push({ label: `材料逾期未到 ${summary.materialOrdersOverdue} 項`, tone: 'attention' })
  }
  if (summary.materialOrdersLate) {
    flags.push({ label: `材料到貨晚於進場 ${summary.materialOrdersLate} 項`, tone: 'attention' })
  }
  if (summary.pendingCrewClaims) {
    flags.push({ label: `師傅請款待核對 ${summary.pendingCrewClaims} 筆`, tone: 'attention' })
  }
  if (summary.overdueCrewReports) {
    flags.push({ label: `師傅沒回報完工 ${summary.overdueCrewReports} 組`, tone: 'info' })
  }
  if (summary.openRepairs) {
    flags.push({ label: `業主報修 ${summary.openRepairs} 項`, tone: 'attention' })
  }
  if (summary.openPunchItems > 0) {
    flags.push({ label: `驗收缺失 ${summary.openPunchItems} 項`, tone: 'attention' })
  }
  const late = finishOverdueDays(c, today)
  if (late > 0) {
    flags.push({ label: `超過預計完工 ${late} 天`, tone: 'attention' })
  }
  if (summary.overpaymentDue) {
    flags.push({ label: overpaymentLabel(summary.overpaymentDue), tone: 'attention' })
  }
  if (summary.designStepsDue?.length) {
    const [first, ...others] = summary.designStepsDue
    flags.push({ label: `設計：${first.name} ${formatDay(first.dueOn)}${others.length > 0 ? `，另有 ${others.length} 步` : ''}`, tone: 'attention' })
  }
  if (summary.overdueDeposits) {
    flags.push({ label: `押金到期未退 ${summary.overdueDeposits} 筆`, tone: 'attention' })
  }
  if (summary.depositsMissingRefundDate) {
    flags.push({ label: `押金未填退還日 ${summary.depositsMissingRefundDate} 筆`, tone: 'attention' })
  }
  if (summary.overdueTodos) {
    flags.push({ label: `待辦逾期 ${summary.overdueTodos} 項`, tone: 'attention' })
  }
  if (summary.pendingSelections > 0) {
    flags.push({ label: `選材待確認 ${summary.pendingSelections} 項`, tone: 'info' })
  }
  if (c.warranty?.status === 'expiring') {
    flags.push({ label: c.warranty.daysLeft === 0 ? '保固今天到期' : `保固 ${c.warranty.daysLeft} 天後到期`, tone: 'attention' })
  }
  const permit = permitFlag(c)
  if (permit) {
    flags.push(permit)
  }
  return flags
}

export function expiryLabel(document: string, daysLeft: number): string {
  return daysLeft <= 0 ? `${document}今天到期` : `${document} ${daysLeft} 天後到期`
}

function permitFlag(c: Case): CaseFlag | null {
  if (!c.needsPermit) {
    return null
  }
  const stage = caseStage(c)
  switch (c.permitStage) {
    case '':
    case 'reviewing':
      if (stage === 'quoting') {
        return { label: c.permitStage === '' ? '需室內裝修許可' : '裝修許可審查中', tone: 'info' }
      }
      return { label: '尚未取得裝修許可', tone: 'attention' }
    case 'approved':
      return stage === 'done' ? { label: '待申請竣工查驗', tone: 'attention' } : null
    default:
      return null
  }
}

export const waitingClientAnchor = 'waiting-client'

type CardDestination = Exclude<CaseTabKey, 'site'> | SiteView | MoneyView | QuoteView | typeof waitingClientAnchor

const cardDestinations: { tab: CardDestination; when: (summary: CaseSummary) => boolean }[] = [
  { tab: 'schedule', when: (s) => Boolean(s.waitingCrewIssues || s.crewChangeDrafts?.length || s.crewResultsToTell?.length) },
  { tab: 'payments', when: (s) => Boolean(s.paymentOverdueDays) },
  { tab: 'changes', when: (s) => Boolean(s.changeReplyOverdue) },
  { tab: 'quotes', when: (s) => s.quoteExpiresInDays !== undefined && s.quoteExpiresInDays !== null },
  { tab: waitingClientAnchor, when: (s) => Boolean(s.clientRemindsDue) },
  { tab: 'payments', when: (s) => Boolean(s.pendingTransferReports || s.overdueTransferReported) },
  { tab: 'schedule', when: (s) => Boolean(s.appointmentRequests || s.openCrewIssues) },
  { tab: 'logs', when: (s) => Boolean(s.openCrewRequests) },
  { tab: 'selections', when: (s) => Boolean(s.clientItemsDue || s.selectionsToRedo || s.selectionsToPrice) },
  { tab: 'selections', when: (s) => Boolean(s.materialOrdersOverdue || s.materialOrdersLate) },
  { tab: 'expenses', when: (s) => Boolean(s.pendingCrewClaims) },
  { tab: 'quotes', when: (s) => Boolean(s.openQuoteQuestions) },
  { tab: 'design-agreement', when: (s) => Boolean(s.openAgreementQuestions) },
  { tab: 'changes', when: (s) => Boolean(s.openClientRequests || s.changeDrafts?.length) },
  { tab: 'punch', when: (s) => Boolean(s.openRepairs) },
  { tab: 'deposits', when: (s) => Boolean(s.overdueDeposits || s.depositsMissingRefundDate) },
  { tab: 'payments', when: (s) => Boolean(s.retentionDue || s.billingReady) },
  { tab: 'changes', when: (s) => s.pendingChangeTotal !== 0 || s.changeOrderWarning },
  { tab: 'punch', when: (s) => s.openPunchItems > 0 },
  { tab: 'selections', when: (s) => s.pendingSelections > 0 },
  { tab: 'schedule', when: (s) => Boolean(s.overdueCrewReports) },
  { tab: 'design-steps', when: (s) => Boolean(s.designStepsDue?.length) },
]

export function caseCardPath(c: Case): string {
  const destination = cardDestinations.find((d) => d.when(c.summary))
  if (destination?.tab === waitingClientAnchor) {
    return `/cases/${c.id}#${waitingClientAnchor}`
  }
  return destination ? `/cases/${c.id}?tab=${destination.tab}` : `/cases/${c.id}`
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
