import type { Case, CaseSummary, DueDesignStep } from '../api/types.ts'
import type { CaseTabKey, MoneyView, QuoteView, SiteView } from './caseTabs.ts'
import { otherOpenCrewIssues } from './crewIssues.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { finishOverdueDays } from './plannedDates.ts'
import { crewRequestsAnchor } from './crewRequests.ts'
import { crewClaimsAnchor } from './crewClaims.ts'
import { formatDay } from './schedule.ts'
import { unseenCrewCount, unseenCrewsLabel } from './drawingUpdates.ts'
import { overpaymentLabel } from './settlement.ts'
import type { TodayFocus } from './todayTasks.ts'

export const followUpDays = 3

export type CaseFlag = { label: string; tone: 'danger' | 'attention' | 'info'; like?: TodayFocus; keep?: boolean }

export function designStepsText([first, ...others]: DueDesignStep[]): string {
  return first ? `設計：${first.name} ${formatDay(first.dueOn)}${others.length > 0 ? `，另有 ${others.length} 步` : ''}` : ''
}

function readText(opened: boolean | undefined): string {
  return opened ? '，業主已讀' : '，業主還沒開'
}

export function clientTodosWaiting(summary: CaseSummary): number {
  return Math.max(0, (summary.clientTodos ?? 0) - (summary.outdatedCreditQuotes?.length ?? 0))
}

function withoutBlockedQuote(summary: CaseSummary): CaseSummary {
  return summary.outdatedCreditQuotes?.length
    ? { ...summary, clientTodos: clientTodosWaiting(summary), quoteWaitingDays: null, quoteExpiresInDays: null, quoteOpened: false }
    : summary
}

function clientWaitFlags(summary: CaseSummary): CaseFlag[] {
  const waiting = summary.clientTodos ?? 0
  const reminds = summary.clientRemindsDue ?? 0
  const expired = summary.clientRemindsExpired ?? 0
  const changeLate = summary.changeReplyOverdue ?? 0
  const expiresIn = summary.quoteExpiresInDays ?? null
  const quoteDays = summary.quoteWaitingDays
  const named: CaseFlag[] = []
  if (changeLate) {
    const amount = summary.pendingChangeTotal !== 0 ? `，待簽 ${formatMoney(summary.pendingChangeTotal)}` : ''
    named.push({ label: `變更單超過回覆期限 ${changeLate} 張${amount}`, tone: 'danger' })
  }
  if (expiresIn !== null) {
    named.push({ label: `${expiryLabel('報價', expiresIn)}${quoteDays === null ? '' : readText(summary.quoteOpened)}`, tone: 'attention' })
  }
  const namedReminds = changeLate + (expiresIn === null ? 0 : 1)
  if (reminds > namedReminds) {
    named.push({ label: `該提醒業主（${reminds} 份）${expired ? `，${expired} 份已過期` : ''}`, tone: expired ? 'danger' : 'attention', like: 'remind' })
  }
  if (summary.pendingChangeTotal !== 0 && !changeLate) {
    const late = summary.changeWaitingDays !== null && summary.changeWaitingDays >= followUpDays
    const days = late ? `，已 ${summary.changeWaitingDays} 天` : ''
    named.push({ label: `變更單待簽 ${formatMoney(summary.pendingChangeTotal)}${days}${summary.changeOpened || late ? readText(summary.changeOpened) : ''}`, tone: 'attention' })
  }
  if (expiresIn === null && quoteDays !== null && quoteDays >= followUpDays) {
    named.push({ label: `報價送出 ${quoteDays} 天未確認${readText(summary.quoteOpened)}`, tone: 'attention' })
  } else if (expiresIn === null && summary.quoteOpened) {
    named.push({ label: '報價已讀未確認', tone: 'info' })
  }
  if (summary.pendingSelections > 0 && !summary.selectionRemindsDue) {
    named.push({ label: `選材待確認 ${summary.pendingSelections} 項`, tone: 'info' })
  }
  const explainedLate = changeLate + expired + (summary.paymentOverdueCount ?? 0) + (summary.overdueTransferReported ?? 0)
  const unexplainedLate = Math.max(0, (summary.overdueClientTodos ?? 0) - explainedLate)
  const explained = named.length > 0 || Boolean(summary.paymentOverdueDays)
  if (waiting > 0 && (unexplainedLate > 0 || !explained)) {
    const late = unexplainedLate > 0 ? `，${unexplainedLate} 項逾期` : ''
    named.push({ label: `等業主 ${waiting} 項${late}`, tone: late ? 'danger' : 'info' })
  }
  return named
}

const toneRank: Record<CaseFlag['tone'], number> = { danger: 0, attention: 1, info: 2 }

export function caseFlags(c: Case, today = todayInTaipei()): CaseFlag[] {
  const flags: CaseFlag[] = []
  const { summary } = c
  if (summary.waitingCrewIssues) {
    flags.push({ label: `師傅停下來等你回覆 ${summary.waitingCrewIssues} 件`, tone: 'danger', like: 'crewIssuesWaiting' })
  }
  if (summary.crewChangeDrafts?.length) {
    flags.push({ label: '變更單草稿還沒傳，師傅停工中', tone: 'danger', like: 'crewChangeDrafts' })
  }
  if (summary.crewResultsToTell?.length) {
    flags.push({ label: '業主回覆了，還沒告訴師傅', tone: 'attention', like: 'crewResults', keep: true })
  }
  if (summary.outdatedCreditQuotes?.length) {
    flags.push({ label: '設計費折抵變了，報價不能簽', tone: 'attention', like: 'quoteCredit', keep: true })
  }
  if (summary.paymentOverdueDays) {
    const count = (summary.paymentOverdueCount ?? 0) > 1 ? `（${summary.paymentOverdueCount} 筆）` : ''
    flags.push({ label: `請款逾期 ${summary.paymentOverdueDays} 天${count}`, tone: 'danger' })
  }
  flags.push(...clientWaitFlags(withoutBlockedQuote(summary)))
  if (summary.pendingTransferReports || summary.overdueTransferReported) {
    flags.push({ label: '業主已回報匯款，待確認', tone: 'attention', like: 'clientReplies', keep: true })
  }
  if (summary.retentionDue) {
    flags.push({ label: summary.retentionDue > 1 ? `保留款可以請款了（${summary.retentionDue} 筆）` : '保留款可以請款了', tone: 'attention', keep: true })
  }
  if (summary.billingReady) {
    flags.push({ label: summary.billingReady > 1 ? `可以請款（${summary.billingReady} 期）` : '可以請款', tone: 'attention', keep: true })
  }
  if (summary.changeOrderWarning) {
    flags.push({ label: '追加減超過 20%', tone: 'attention' })
  }
  if (summary.openClientRequests) {
    flags.push({ label: `業主提問或調整 ${summary.openClientRequests} 項`, tone: 'attention', like: 'clientReplies' })
  }
  if (summary.appointmentRequests) {
    flags.push({ label: `業主想改到場時間 ${summary.appointmentRequests} 個`, tone: 'attention', like: 'clientReplies' })
  }
  if (summary.needsToReview) {
    flags.push({ label: `業主補充了需求清單 ${summary.needsToReview} 項`, tone: 'attention', like: 'clientReplies' })
  }
  if (summary.outletsToReview) {
    flags.push({ label: `業主補充了開關插座表 ${summary.outletsToReview} 項`, tone: 'attention', like: 'clientReplies' })
  }
  if (otherOpenCrewIssues(summary) > 0) {
    flags.push({ label: `師傅回報現場問題 ${otherOpenCrewIssues(summary)} 件`, tone: 'attention', like: 'crewIssues' })
  }
  if (unseenCrewCount(summary) > 0) {
    flags.push({ label: `${unseenCrewsLabel([summary])} ${unseenCrewCount(summary)} 組`, tone: 'attention', like: 'drawingUpdates' })
  }
  if (summary.openCrewRequests) {
    flags.push({ label: `師傅要的東西 ${summary.openCrewRequests} 項`, tone: 'attention' })
  }
  if (summary.clientItemsDue) {
    flags.push({ label: `業主自備品 ${summary.clientItemsDue} 項快到期`, tone: 'attention', like: 'clientItems' })
  }
  if (summary.selectionsToOrder?.length) {
    flags.push({ label: `選材該下訂 ${summary.selectionsToOrder.length} 項`, tone: 'attention', like: 'selectionsToOrder' })
  }
  if (summary.materialOrdersOverdue) {
    flags.push({ label: `材料逾期未到 ${summary.materialOrdersOverdue} 項`, tone: 'attention', like: 'materialOrders' })
  }
  if (summary.materialOrdersLate) {
    flags.push({ label: `材料到貨晚於進場 ${summary.materialOrdersLate} 項`, tone: 'attention', like: 'materialOrders' })
  }
  if (summary.pendingCrewClaims) {
    flags.push({ label: `師傅請款待核對 ${summary.pendingCrewClaims} 筆`, tone: 'attention', like: 'crewClaims', keep: true })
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
    flags.push({ label: overpaymentLabel(summary.overpaymentDue), tone: 'attention', keep: true })
  }
  if (summary.designStepsDue?.length) {
    flags.push({ label: designStepsText(summary.designStepsDue), tone: 'attention', like: 'designSteps' })
  }
  if (summary.overdueDeposits) {
    flags.push({ label: `押金到期未退 ${summary.overdueDeposits} 筆`, tone: 'attention', keep: true })
  }
  if (summary.depositsMissingRefundDate) {
    flags.push({ label: `押金未填退還日 ${summary.depositsMissingRefundDate} 筆`, tone: 'attention' })
  }
  if (summary.overdueTodos) {
    flags.push({ label: `待辦逾期 ${summary.overdueTodos} 項`, tone: 'attention' })
  }
  if (c.warranty?.status === 'expiring') {
    flags.push({ label: c.warranty.daysLeft === 0 ? '保固今天到期' : `保固 ${c.warranty.daysLeft} 天後到期`, tone: 'attention', like: 'warrantyCheckin' })
  }
  const permit = permitFlag(c)
  if (permit) {
    flags.push(permit)
  }
  return flags.sort((a, b) => toneRank[a.tone] - toneRank[b.tone])
}

const cardFlagLimit = 4

export type CardFlags = { shown: CaseFlag[]; more: number }

export function cardFlags(c: Case, focus: TodayFocus | null = null, today = todayInTaipei()): CardFlags {
  const flags = caseFlags(c, today).filter((flag) => !focus || flag.like !== focus)
  const kept = flags.filter((flag) => flag.keep || flag.tone === 'danger')
  const room = Math.max(0, cardFlagLimit - kept.length)
  const others = flags.filter((flag) => !kept.includes(flag))
  const hidden = others.length > room + 1 ? new Set(others.slice(room)) : new Set<CaseFlag>()
  return { shown: flags.filter((flag) => !hidden.has(flag)), more: hidden.size }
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

const cardAnchors = [waitingClientAnchor, crewRequestsAnchor, crewClaimsAnchor] as const

type CaseAnchor = (typeof cardAnchors)[number]

type CardDestination = Exclude<CaseTabKey, 'site'> | SiteView | MoneyView | QuoteView | CaseAnchor

const cardDestinations: { tab: CardDestination; when: (summary: CaseSummary) => boolean }[] = [
  { tab: 'schedule', when: (s) => Boolean(s.waitingCrewIssues || s.crewChangeDrafts?.length || s.crewResultsToTell?.length) },
  { tab: 'payments', when: (s) => Boolean(s.paymentOverdueDays) },
  { tab: 'changes', when: (s) => Boolean(s.changeReplyOverdue) },
  { tab: 'quotes', when: (s) => Boolean(s.outdatedCreditQuotes?.length) },
  { tab: 'quotes', when: (s) => s.quoteExpiresInDays !== undefined && s.quoteExpiresInDays !== null },
  { tab: waitingClientAnchor, when: (s) => Boolean(s.clientRemindsDue) },
  { tab: 'payments', when: (s) => Boolean(s.pendingTransferReports || s.overdueTransferReported) },
  { tab: 'schedule', when: (s) => Boolean(s.appointmentRequests || s.openCrewIssues) },
  { tab: 'schedule', when: (s) => Boolean(s.unseenCrewChanges?.length) },
  { tab: 'documents', when: (s) => Boolean(s.unseenDrawings?.length) },
  { tab: crewRequestsAnchor, when: (s) => Boolean(s.openCrewRequests) },
  { tab: 'selections', when: (s) => Boolean(s.clientItemsDue || s.selectionsToRedo || s.selectionsToPrice) },
  { tab: 'selections', when: (s) => Boolean(s.materialOrdersOverdue || s.materialOrdersLate) },
  { tab: crewClaimsAnchor, when: (s) => Boolean(s.pendingCrewClaims) },
  { tab: 'quotes', when: (s) => Boolean(s.openQuoteQuestions) },
  { tab: 'design-agreement', when: (s) => Boolean(s.openAgreementQuestions) },
  { tab: 'proposals', when: (s) => Boolean(s.needsToReview || s.outletsToReview) },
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
  if (cardAnchors.some((anchor) => anchor === destination?.tab)) {
    return `/cases/${c.id}#${destination?.tab}`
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

export function caseStageLabel(stage: CaseStage): string {
  return caseStages.find((option) => option.key === stage)?.label ?? ''
}

export function caseStage(c: Case): CaseStage {
  if (c.acceptedAt) {
    return 'done'
  }
  return c.summary.confirmedQuoteTotal > 0 ? 'building' : 'quoting'
}
