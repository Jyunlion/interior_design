import { caseLookbackPath } from './caseLookbackPath.ts'
import type { Case } from '../api/types.ts'

export type ListKind = 'needs' | 'outlets' | 'lights' | 'doors' | 'aircons' | 'cabinets'

export function listPath(kind: ListKind, caseId: number): string {
  return `/cases/${caseId}/${kind}`
}

export const furnishingsPath = (caseId: number, from?: 'selections') => `/cases/${caseId}/furnishings${from ? `?from=${from}` : ''}`

export const drawingSetPath = (caseId: number) => `/cases/${caseId}?tab=documents`

export const siteKeysAnchor = 'site-keys'
export const crewPricesAnchor = 'crew-prices'
export const caseProfitAnchor = 'profit'

export function caseMarginPath(caseId: number, completed: boolean): string {
  return completed ? caseLookbackPath(caseId) : `/cases/${caseId}?tab=expenses#${caseProfitAnchor}`
}

export function scheduleAnchor(scheduleId: number): string {
  return `schedule-${scheduleId}`
}

export function crewPayAnchor(scheduleId: number): string {
  return `crew-pay-${scheduleId}`
}

export function crewPayPath(caseId: number, scheduleId: number): string {
  return `/cases/${caseId}?tab=schedule#${crewPayAnchor(scheduleId)}`
}

export type VisitEdit = 'date' | 'pay'

export function schedulePath(caseId: number, scheduleId: number): string {
  return `/cases/${caseId}?tab=schedule#${scheduleAnchor(scheduleId)}`
}

export const itemSizesAnchor = 'item-sizes'
export const itemSizesPath = (caseId: number) => `/cases/${caseId}?tab=selections#${itemSizesAnchor}`

export function needsPath(caseId: number, from?: 'proposals' | 'quotes'): string {
  return `${listPath('needs', caseId)}${from ? `?from=${from}` : ''}`
}

export const materialOrdersAnchor = 'material-orders'
export const materialOrdersPagePath = '/materials'

export function materialOrderCasePath(caseId: number): string {
  return `/cases/${caseId}?tab=selections#${materialOrdersAnchor}`
}

export const crewClaimsAnchor = 'crew-claims'
export const billingDueAnchor = 'billing-due'

export function billingDuePath(caseId: number): string {
  return `/cases/${caseId}?tab=payments#${billingDueAnchor}`
}

export function installmentAnchor(id: number): string {
  return `payment-${id}`
}

export function installmentPath(caseId: number, id: number): string {
  return `/cases/${caseId}?tab=payments#${installmentAnchor(id)}`
}

export function transferReportPath({ id, summary }: Pick<Case, 'id' | 'summary'>): string {
  return summary.firstReportedMilestoneId ? installmentPath(id, summary.firstReportedMilestoneId) : `/cases/${id}?tab=payments`
}

export const crewIssuesAnchor = 'crew-issues'

export function crewIssuesPath(caseId: number): string {
  return `/cases/${caseId}?tab=schedule#${crewIssuesAnchor}`
}

export const clientRefundsAnchor = 'client-refunds'

export function clientRefundsPath(caseId: number): string {
  return `/cases/${caseId}/settlement#${clientRefundsAnchor}`
}

export const selectionOrdersAnchor = 'selections-to-order'

export function selectionOrdersPath(caseId: number): string {
  return `/cases/${caseId}?tab=selections#${selectionOrdersAnchor}`
}

export const clientItemsAnchor = 'client-items'
export const warrantyCheckinAnchor = 'warranty-checkin'
export const caseFeedbackAnchor = 'case-feedback'

export function estimatePath(caseId: number): string {
  return `/cases/${caseId}/estimate`
}

export const moveInAnchor = 'move-in'
export const moveInPath = (caseId: number) => `/cases/${caseId}?tab=schedule#${moveInAnchor}`

export type CaseFormPart = 'dates' | 'permit' | 'site' | 'invoice' | 'warranty' | 'lifecycle'

export function caseFormPath(caseId: number, part: CaseFormPart, returnTo = ''): string {
  return `/cases/${caseId}/edit${returnTo && `?return=${encodeURIComponent(returnTo)}`}#case-${part}`
}
