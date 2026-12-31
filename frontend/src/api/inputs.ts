import type { CrewDates, NewCaseInput, CancelAcceptanceInput, CaseInput, ClientErrorInput, ConstructionContractInput, ContractClause, CrewAssignmentInput, CrewDatesTold, CrewDatesToldInput, CrewDatesUntoldInput, CrewInsuranceInput, CrewRequestHandleInput, CrewShiftInput, CrewShiftUndoInput, CrewWeekLinksInput, DefectAcceptInput, DefectAcceptancesInput, DefectAnswersToldInput, DefectDeclineInput, InspirationFromPhotoInput, InvoiceInfoInput, LaterItemInput, LaterItemsInput, PhotoSpotInput, PhotoSpotNameInput, PhotoSpotPhotoInput, PlanPinChangeInput, PlanPinInput, ShiftNoticeInput, TaskSnoozeClearInput, TaskSnoozeInput, TodoAckInput, TodoBulkInput, TodoInput, ValidUntilInput, VisitsCalledOffInput } from './types.ts'

type Fields<T> = Record<keyof T, true>

export function only<T extends object>(fields: Fields<T>) {
  return (value: T): T => Object.fromEntries(Object.keys(fields).map((key) => [key, value[key as keyof T]])) as T
}

export const crewDatesInput = only<CrewDates>({ startsOn: true, endsOn: true })
const crewAssignmentFields = only<CrewAssignmentInput>({ trade: true, crewName: true, crewPhone: true, startsOn: true, endsOn: true, note: true, agreedPay: true, dayRate: true, sundayWork: true, photoList: true, standards: true, sameCrew: true, extras: true, answersReschedule: true })

export function crewAssignmentInput(input: CrewAssignmentInput): CrewAssignmentInput {
  const fields = crewAssignmentFields(input)
  return fields.answersReschedule ? { ...fields, answersReschedule: crewDatesInput(fields.answersReschedule) } : fields
}

export const todoInput = only<TodoInput>({ title: true, dueOn: true, forClient: true })
export const clientErrorInput = only<ClientErrorInput>({ kind: true, message: true, stack: true, url: true })
export const crewRequestHandleInput = only<CrewRequestHandleInput>({ reply: true })
export const caseInput = only<CaseInput>({ name: true, clientName: true, clientPhone: true, address: true, areaPing: true, needsPermit: true, permitStage: true, notes: true, warrantyStart: true, warrantyMonths: true, startOn: true, finishOn: true, siteRules: true, offWeekdays: true, workOnHolidays: true, extraOffDates: true, workHours: true, budget: true })
export const newCaseInput = only<NewCaseInput>({ name: true, clientName: true, clientPhone: true, address: true, areaPing: true, needsPermit: true, permitStage: true, notes: true, warrantyStart: true, warrantyMonths: true, startOn: true, finishOn: true, siteRules: true, offWeekdays: true, workOnHolidays: true, extraOffDates: true, workHours: true, budget: true, key: true })
export const validUntilInput = only<ValidUntilInput>({ validUntil: true })
export const todoAckInput = only<TodoAckInput>({ note: true })
export const invoiceInfoInput = only<InvoiceInfoInput>({ buyerType: true, buyerName: true, taxId: true, carrier: true })
export const crewInsuranceInput = only<CrewInsuranceInput>({ expiresOn: true, note: true })
export const taskSnoozeInput = only<TaskSnoozeInput>({ taskKey: true, fingerprint: true, until: true })
export const taskSnoozeClearInput = only<TaskSnoozeClearInput>({ taskKey: true, fingerprint: true })
export const todoBulkInput = only<TodoBulkInput>({ titles: true, dueOn: true, dueDates: true, forClient: true })
const contractClause = only<ContractClause>({ title: true, body: true })
const constructionContractFields = only<ConstructionContractInput>({ reviewDays: true, payDays: true, delayBasisPoints: true, delayCapPercent: true, clientAddress: true, clauses: true })
export const constructionContractInput = (input: ConstructionContractInput) => constructionContractFields({ ...input, clauses: input.clauses.map(contractClause) })
export const inspirationFromPhotoInput = only<InspirationFromPhotoInput>({ room: true })
export const planPinInput = only<PlanPinInput>({ kind: true, itemId: true, note: true, x: true, y: true })
export const planPinChangeInput = only<PlanPinChangeInput>({ note: true, x: true, y: true })
const crewShiftFields = only<CrewShiftInput>({ startsOn: true, endsOn: true, picked: true, version: true, finishOn: true, finishReason: true, reason: true, visit: true, changeOrderIds: true })
export const crewShiftInput = (input: CrewShiftInput) => crewShiftFields({ ...input, visit: input.visit && crewAssignmentInput(input.visit) })
export const crewShiftUndoInput = only<CrewShiftUndoInput>({ key: true })
export const shiftNoticeInput = only<ShiftNoticeInput>({ key: true, sent: true, done: true })
export const photoSpotInput = only<PhotoSpotInput>({ name: true, photoId: true })
export const photoSpotNameInput = only<PhotoSpotNameInput>({ name: true })
export const photoSpotPhotoInput = only<PhotoSpotPhotoInput>({ photoId: true })
export const cancelAcceptanceInput = only<CancelAcceptanceInput>({ reason: true })
export const defectAcceptInput = only<DefectAcceptInput>({ id: true, location: true, description: true, trade: true })
const defectAcceptancesFields = only<DefectAcceptancesInput>({ items: true })
export const defectAcceptancesInput = (input: DefectAcceptancesInput) => defectAcceptancesFields({ items: input.items.map(defectAcceptInput) })
export const defectDeclineInput = only<DefectDeclineInput>({ reply: true })
export const crewWeekLinksInput = only<CrewWeekLinksInput>({ from: true })
export const crewDatesTold = only<CrewDatesTold>({ id: true, startsOn: true, endsOn: true })
const crewDatesToldFields = only<CrewDatesToldInput>({ visits: true })
export const crewDatesToldInput = (input: CrewDatesToldInput) => crewDatesToldFields({ visits: input.visits.map(crewDatesTold) })
export const crewDatesUntoldInput = only<CrewDatesUntoldInput>({ visitIds: true, sentAt: true })
export const visitsCalledOffInput = only<VisitsCalledOffInput>({ visitIds: true })
export const defectAnswersToldInput = only<DefectAnswersToldInput>({ ids: true })
export const laterItemInput = only<LaterItemInput>({ key: true, left: true, item: true })
export const laterItemsInput = only<LaterItemsInput>({ batch: true, taxRate: true, items: true })
