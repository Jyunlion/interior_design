import { api } from '../api/client.ts'
import { contractsApi } from '../api/contracts.ts'
import type { CaseClientTodo, ClientTodoKind } from '../api/types.ts'
import { acceptanceReminderMessage, changeOrderReminderMessage, daysWaitingSince, designAgreementReminderMessage, drawingApprovalReminderMessage, meetingReminderMessage, meetingTodoMeeting, proposalReminderMessage, quoteReminderMessage, selectionsReminderMessage, settlementReminderMessage, waitedTooLong, sizesReminderMessage, needsReminderMessage } from './clientReminders.ts'
import { handoverReminderMessage } from './handover.ts'
import { cabinetsReminderMessage, doorsReminderMessage, airconsReminderMessage, lightsReminderMessage, outletsReminderMessage } from './listReminders.ts'
import { contractReminderMessage } from './contractMessages.ts'
import { extendedValidUntil, quoteExpiresInDays } from './quoteValidity.ts'
import { dueDecisions } from './selectionDecisions.ts'
import { shareUrl, shareUrlAt } from './share.ts'
import type { MessageCase } from './myWords.ts'
import { itemSizesAnchor } from './casePlaces.ts'

export const remindAgainDays = 3

const waitReminderKinds: ClientTodoKind[] = ['meeting', 'selections', 'acceptance', 'settlement', 'drawing', 'handover', 'proposal', 'design_agreement', 'construction_contract', 'needs', 'outlets', 'cabinets', 'lights', 'doors', 'aircons', 'item_sizes']

const expiringKinds: ClientTodoKind[] = ['quote', 'design_agreement']

export function todoExpiresIn(todo: CaseClientTodo, today: string): number | null {
  return expiringKinds.includes(todo.kind) && todo.dueOn && !todo.overdue ? quoteExpiresInDays(todo.dueOn, today) : null
}

export function canExtendTodo(todo: CaseClientTodo, today: string): boolean {
  return expiringKinds.includes(todo.kind) && Boolean(todo.dueOn) && (todo.overdue || todoExpiresIn(todo, today) !== null)
}

export async function extendTodo(todo: CaseClientTodo, today: string): Promise<{ validUntil: string; expired: boolean }> {
  const validUntil = extendedValidUntil(todo.dueOn ?? '', today)
  return todo.kind === 'design_agreement' ? api.setDesignAgreementValidUntil(todo.targetId, validUntil) : api.setQuoteValidUntil(todo.targetId, validUntil)
}

export function canRemindTodo(todo: CaseClientTodo, today: string): boolean {
  if (todo.edited || (todo.signFrom ?? '') > today || (todo.kind === 'item_sizes' && !todo.token)) {
    return false
  }
  if (canExtendTodo(todo, today)) {
    return true
  }
  if (todo.kind === 'selections' && todo.since && dueDecisions(todo.decisions, today).length > 0) {
    return true
  }
  if (waitReminderKinds.includes(todo.kind)) {
    return Boolean(todo.since) && waitedTooLong(todo.waitingDays)
  }
  return todo.kind === 'change_order' && todo.overdue
}

export function remindedRecently(todo: Pick<CaseClientTodo, 'lastRemindedAt'>, today: string): boolean {
  return Boolean(todo.lastRemindedAt) && daysWaitingSince(todo.lastRemindedAt ?? '', today) < remindAgainDays
}

export function remindersDue(todos: CaseClientTodo[], today: string): CaseClientTodo[] {
  return todos.filter((todo) => canRemindTodo(todo, today) && !remindedRecently(todo, today))
}

export function todoReminderMessage(caseData: MessageCase, todo: CaseClientTodo): string {
  const link = shareUrl(todo.token ?? '')
  switch (todo.kind) {
    case 'meeting':
      return meetingReminderMessage(caseData, meetingTodoMeeting(todo.title), link)
    case 'selections':
      return selectionsReminderMessage(caseData, todo.count ?? 0, link, todo.decisions)
    case 'acceptance':
      return acceptanceReminderMessage(caseData, todo.fixedCount ?? 0, link)
    case 'handover':
      return handoverReminderMessage(caseData, todo.count ?? 0, link)
    case 'settlement':
      return settlementReminderMessage(caseData, todo.amount ?? 0, link)
    case 'drawing':
      return drawingApprovalReminderMessage(caseData, todo.title, link)
    case 'proposal':
      return proposalReminderMessage(caseData, todo.title, link)
    case 'needs':
      return needsReminderMessage(caseData, link)
    case 'outlets':
      return outletsReminderMessage(caseData, link)
    case 'cabinets':
      return cabinetsReminderMessage(caseData, link)
    case 'lights':
      return lightsReminderMessage(caseData, link)
    case 'doors':
      return doorsReminderMessage(caseData, link)
    case 'aircons':
      return airconsReminderMessage(caseData, link)
    case 'item_sizes':
      return sizesReminderMessage(caseData, todo.count ?? 0, shareUrlAt(todo.token ?? '', itemSizesAnchor))
    case 'design_agreement':
      return designAgreementReminderMessage(caseData, { total: todo.amount ?? 0, validUntil: todo.dueOn ?? '', expired: todo.overdue }, link)
    case 'construction_contract':
      return contractReminderMessage(caseData, todo.amount ?? 0, link)
    case 'change_order':
      return changeOrderReminderMessage(
        caseData,
        { label: todo.title, total: todo.amount ?? 0, extraDays: todo.extraDays ?? 0 },
        link,
      )
    default:
      return quoteReminderMessage(caseData, { validUntil: todo.dueOn ?? '', expired: todo.overdue }, link)
  }
}

export async function recordTodoReminder(caseId: number, todo: CaseClientTodo): Promise<{ lastRemindedAt?: string | null; remindCount?: number }> {
  switch (todo.kind) {
    case 'change_order':
      return api.recordChangeOrderReminder(todo.targetId)
    case 'meeting':
      return api.recordMeetingReminder(todo.targetId)
    case 'selections':
      return api.recordSelectionsReminder(caseId)
    case 'acceptance':
      return api.recordAcceptanceReminder(caseId)
    case 'handover':
      return api.recordHandoverReminder(caseId)
    case 'proposal':
      return api.recordProposalReminder(todo.targetId)
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons':
      await { needs: api.recordNeedsReminder, outlets: api.recordOutletsReminder, cabinets: api.recordCabinetsReminder, lights: api.recordLightsReminder, doors: api.recordDoorsReminder, aircons: api.recordAirconsReminder }[todo.kind](caseId)
      return { lastRemindedAt: new Date().toISOString(), remindCount: (todo.remindCount ?? 0) + 1 }
    case 'item_sizes':
      return api.recordSizesAsked(caseId)
    case 'design_agreement':
      return api.recordDesignAgreementReminder(todo.targetId)
    case 'construction_contract':
      return contractsApi.recordReminder(todo.targetId)
    case 'settlement':
      return api.recordSettlementReminder(todo.targetId)
    case 'drawing':
      return api.recordDocumentApprovalReminder(todo.targetId).then((document) => ({
        lastRemindedAt: document.approval?.lastRemindedAt,
        remindCount: document.approval?.remindCount,
      }))
    default:
      return api.recordQuoteReminder(todo.targetId)
  }
}
