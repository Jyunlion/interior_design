import type { Case, CaseClientTodo, CaseSummary, DueDesignStep } from '../api/types.ts'
import type { CaseTabTarget, LandingTab } from './caseTabs.ts'
import { formatDay } from './dateText.ts'
import { visitsTab } from './caseTabs.ts'

export const followUpDays = 3

export function designStepsText([first, ...others]: DueDesignStep[]): string {
  return first ? `設計：${first.name} ${formatDay(first.dueOn)}${others.length > 0 ? `，另有 ${others.length} 步` : ''}` : ''
}

export function clientTodosWaiting(summary: CaseSummary): number {
  return Math.max(0, (summary.clientTodos ?? 0) - (summary.outdatedCreditQuotes?.length ?? 0))
}

export function sentTodos(todos: CaseClientTodo[]): CaseClientTodo[] {
  return todos.filter((todo) => !todo.unsent)
}

export function expiryLabel(document: string, daysLeft: number): string {
  return daysLeft <= 0 ? `${document}今天到期` : `${document} ${daysLeft} 天後到期`
}

export const waitingClientAnchor = 'waiting-client'

type CardDestination = CaseTabTarget | 'top'

const cardDestinations: { tab: CardDestination; when: (summary: CaseSummary) => boolean }[] = [
  { tab: 'schedule', when: (s) => Boolean(s.waitingCrewIssues || s.crewChangeDrafts?.length || s.crewResultsToTell?.length) },
  { tab: 'payments', when: (s) => Boolean(s.paymentOverdueDays) },
  { tab: 'changes', when: (s) => Boolean(s.changeReplyOverdue) },
  { tab: 'quotes', when: (s) => Boolean(s.outdatedCreditQuotes?.length) },
  { tab: 'quotes', when: (s) => s.quoteExpiresInDays !== undefined && s.quoteExpiresInDays !== null },
  { tab: 'top', when: (s) => Boolean(s.clientRemindsDue) },
  { tab: 'payments', when: (s) => Boolean(s.pendingTransferReports || s.overdueTransferReported) },
  { tab: visitsTab, when: (s) => Boolean(s.appointmentRequests) },
  { tab: 'schedule', when: (s) => Boolean(s.openCrewIssues || s.crewFixes?.length) },
  { tab: 'schedule', when: (s) => Boolean(s.unseenCrewChanges?.length) },
  { tab: 'documents', when: (s) => Boolean(s.unseenDrawings?.length) },
  { tab: 'top', when: (s) => Boolean(s.openCrewRequests) },
  { tab: 'selections', when: (s) => Boolean(s.clientItemsDue || s.selectionsToRedo || s.selectionsToPrice) },
  { tab: 'selections', when: (s) => Boolean(s.materialOrdersOverdue || s.materialOrdersLate) },
  { tab: 'top', when: (s) => Boolean(s.pendingCrewClaims) },
  { tab: 'quotes', when: (s) => Boolean(s.openQuoteQuestions || s.openContractQuestions) },
  { tab: 'design-agreement', when: (s) => Boolean(s.openAgreementQuestions) },
  { tab: 'payments', when: (s) => Boolean(s.openSettlementQuestions) },
  { tab: 'documents', when: (s) => Boolean(s.openDrawingQuestions) },
  { tab: 'meetings', when: (s) => Boolean(s.openMeetingQuestions) },
  { tab: 'selections', when: (s) => Boolean(s.openSelectionQuestions) },
  { tab: 'quotes', when: (s) => Boolean(s.crewPricesBack) },
  { tab: 'schedule', when: (s) => Boolean(s.workOrdersQuestioned?.length || s.addedAfterDone?.length || s.crewPayUnset?.length) },
  { tab: 'proposals', when: (s) => Boolean(s.proposalsAsked?.length) },
  { tab: 'design', when: (s) => Boolean(s.listsAsked?.length || s.needsToReview || s.outletsToReview || s.cabinetsToReview || s.lightsToReview || s.doorsToReview || s.airconsToReview) },
  { tab: 'selections', when: (s) => Boolean(s.sizesToReview) },
  { tab: 'changes', when: (s) => Boolean(s.openClientRequests || s.changeDrafts?.length || s.changeOrdersToShift?.length) },
  { tab: 'punch', when: (s) => Boolean(s.openRepairs || s.openDefectReports) },
  { tab: 'deposits', when: (s) => Boolean(s.overdueDeposits || s.depositsMissingRefundDate) },
  { tab: 'payments', when: (s) => Boolean(s.retentionDue || s.billingReady) },
  { tab: 'changes', when: (s) => s.pendingChangeTotal !== 0 || s.changeOrderWarning },
  { tab: 'punch', when: (s) => s.openPunchItems > 0 },
  { tab: 'selections', when: (s) => s.pendingSelections > 0 },
  { tab: 'schedule', when: (s) => Boolean(s.overdueCrewReports) },
  { tab: 'design-steps', when: (s) => Boolean(s.designStepsDue?.length) },
]

export type CaseView = { whole: 'head' | 'alerts' }

export const wholeCase: CaseView = { whole: 'head' }

export function caseCardPath(c: Case): string {
  const destination = cardDestinations.find((d) => d.when(c.summary))
  return `/cases/${c.id}?tab=${destination && destination.tab !== 'top' ? destination.tab : landingTab(c)}`
}

export function matchesQuery(c: Case, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  return [c.name, c.clientName, c.address, c.clientPhone].some((field) => field.toLowerCase().includes(needle))
}

export type CaseStage = 'designing' | 'quoting' | 'building' | 'done'

export const caseStages: { key: CaseStage | 'all'; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'designing', label: '設計中' },
  { key: 'quoting', label: '報價中' },
  { key: 'building', label: '施工' },
  { key: 'done', label: '已完工' },
]

function waitsForCrews({ stage, crewCame, constructionFinishedAt }: Case): boolean {
  return stage ? stage.phase === 'not_started' : !crewCame && !constructionFinishedAt
}

export type CaseStageMark = CaseStage | 'waiting'

export function caseStageMark(c: Case): CaseStageMark {
  const stage = caseStage(c)
  return stage === 'building' && waitsForCrews(c) ? 'waiting' : stage
}

const stageTexts: Record<CaseStageMark, string> = { designing: '設計中', quoting: '報價中', waiting: '待開工', building: '施工中', done: '已完工' }

export function caseStageText(c: Case): string {
  return stageTexts[caseStageMark(c)]
}

export function caseStage(c: Case): CaseStage {
  if (c.acceptedAt) {
    return 'done'
  }
  if (c.summary.confirmedQuoteTotal > 0) {
    return 'building'
  }
  return c.summary.stillDesigning ? 'designing' : 'quoting'
}

export function beforeSigning(c: Case): boolean {
  return !c.acceptedAt && c.summary.confirmedQuoteTotal <= 0
}

export function landingTab(c: Case): LandingTab {
  return beforeSigning(c) ? 'design' : 'quotes'
}
