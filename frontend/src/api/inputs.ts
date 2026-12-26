import type { AdvanceBillInput, CatalogInput, CrewAssignmentInput, CrewContactInput, CrewDoneInput, CrewRescheduleInput, DocumentTradesInput, ExpenseInput, MeetingInput, NewSelectionInput, PunchItemInput, RepairInput, RetentionInput, SelectionInput, SelectionTradeInput, SiteLogPhraseInput, TodoInput, WarrantyItemInput } from './types.ts'
import type { ClientErrorInput } from './types.ts'
import type { ClientRequestInput, ClientRequestReplyInput } from './types.ts'
import type { QuoteBundleInput, QuoteBundleNameInput } from './types.ts'
import type { MilestoneTriggerInput } from './types.ts'
import type { CareGuideInput } from './types.ts'
import type { CrewLeftoverInput, CrewUnfinishedResolveInput } from './types.ts'
import type { TransferReportInput } from './types.ts'
import type { PaymentInput } from './types.ts'
import type { PaymentDueInput } from './types.ts'
import type { PaymentRecordUpdateInput } from './types.ts'

type Fields<T> = Record<keyof T, true>

export function only<T extends object>(fields: Fields<T>) {
  return (value: T): T => Object.fromEntries(Object.keys(fields).map((key) => [key, value[key as keyof T]])) as T
}

export const catalogInput = only<CatalogInput>({ trade: true, name: true, unit: true, unitPrice: true, brandModel: true, unitCost: true })
export const punchItemInput = only<PunchItemInput>({ location: true, description: true, trade: true, photoIds: true, mark: true })
export const selectionInput = only<SelectionInput>({ location: true, item: true, spec: true, note: true, trade: true, photoIds: true, priceDelta: true, quantityMilli: true, unit: true })
export const newSelectionInput = only<NewSelectionInput>({ location: true, item: true, spec: true, note: true, trade: true, photoIds: true, priceDelta: true, quantityMilli: true, unit: true, decideBy: true, leadDays: true })
export const selectionTradeInput = only<SelectionTradeInput>({ trade: true })
export const documentTradesInput = only<DocumentTradesInput>({ trades: true })
export const expenseInput = only<ExpenseInput>({ spentOn: true, payee: true, trade: true, amount: true, note: true, paid: true, paidOn: true, photoIds: true, reimbursable: true, expectedPayOn: true, invoiceNo: true })
export const crewAssignmentInput = only<CrewAssignmentInput>({ trade: true, crewName: true, crewPhone: true, startsOn: true, endsOn: true, note: true, agreedPay: true, dayRate: true, sundayWork: true, photoList: true, standards: true, sameCrew: true })
export const todoInput = only<TodoInput>({ title: true, dueOn: true, forClient: true })
export const repairInput = only<RepairInput>({ location: true, description: true, name: true, photoIds: true })
export const crewDoneInput = only<CrewDoneInput>({ name: true, note: true, photoIds: true, unfinishedItemKeys: true, handoffNote: true, handoffPhotoIds: true, photosMissingReason: true })
export const meetingInput = only<MeetingInput>({ heldOn: true, title: true, attendees: true, body: true })
export const siteLogPhraseInput = only<SiteLogPhraseInput>({ trade: true, phrase: true })
export const crewRescheduleInput = only<CrewRescheduleInput>({ name: true, startsOn: true, endsOn: true, reason: true })
export const retentionInput = only<RetentionInput>({ retentionMonths: true })
export const crewContactInput = only<CrewContactInput>({ name: true, trades: true, phone: true, lineId: true, note: true, aliases: true })
export const warrantyItemInput = only<WarrantyItemInput>({ trade: true, months: true, note: true })
export const clientErrorInput = only<ClientErrorInput>({ kind: true, message: true, stack: true, url: true })
export const clientRequestInput = only<ClientRequestInput>({ location: true, description: true, name: true, photoIds: true })
export const clientRequestReplyInput = only<ClientRequestReplyInput>({ reply: true })
export const advanceBillInput = only<AdvanceBillInput>({ name: true, expenseIds: true })
export const quoteBundleInput = only<QuoteBundleInput>({ name: true, items: true })
export const quoteBundleNameInput = only<QuoteBundleNameInput>({ name: true })
export const milestoneTriggerInput = only<MilestoneTriggerInput>({ kind: true, trade: true })
export const careGuideInput = only<CareGuideInput>({ trade: true, tips: true })
export const crewLeftoverInput = only<CrewLeftoverInput>({ name: true, note: true, photoIds: true, itemKeys: true })
export const crewUnfinishedResolveInput = only<CrewUnfinishedResolveInput>({ itemKeys: true })
export const transferReportInput = only<TransferReportInput>({ amount: true, transferredOn: true, accountLast5: true, note: true, photoIds: true, bills: true })
export const paymentInput = only<PaymentInput>({ paidAmount: true, paidOn: true, receiptNo: true, method: true, accountLast5: true })
export const paymentDueInput = only<PaymentDueInput>({ dueOn: true })
export const paymentRecordUpdateInput = only<PaymentRecordUpdateInput>({ method: true, accountLast5: true, receiptNo: true, invoiceNotNeeded: true })
export const crewStatementReplyInput = only<CrewStatementReplyInput>({ status: true, note: true, name: true, seen: true })
import type { CrewStatementReplyInput } from './types.ts'
import type { CrewAliasInput } from './types.ts'
export const crewAliasInput = only<CrewAliasInput>({ alias: true })
import type { MarkExpensesPaidInput } from './types.ts'
export const markExpensesPaidInput = only<MarkExpensesPaidInput>({ ids: true, paidOn: true })
import type { TransferReportDismissInput } from './types.ts'
export const transferReportDismissInput = only<TransferReportDismissInput>({ reason: true })
import type { PunchDispatchInput, PunchFixInput } from './types.ts'
export const punchDispatchInput = only<PunchDispatchInput>({ trade: true })
export const punchFixInput = only<PunchFixInput>({ name: true, note: true, photoIds: true })
import type { PaymentRecordDeleteInput } from './types.ts'
export const paymentRecordDeleteInput = only<PaymentRecordDeleteInput>({ reason: true })
import type { DepositInput, DepositRefundInput } from './types.ts'
export const depositInput = only<DepositInput>({ payee: true, amount: true, paidOn: true, expectedRefundOn: true, note: true })
export const depositRefundInput = only<DepositRefundInput>({ refundedOn: true, refundedAmount: true })
import type { AppointmentInput } from './types.ts'
export const appointmentInput = only<AppointmentInput>({ startsOn: true, startsAt: true, title: true, place: true, note: true, agreed: true })
import type { CrewRequestHandleInput, CrewRequestInput } from './types.ts'
export const crewRequestInput = only<CrewRequestInput>({ name: true, item: true, quantity: true, neededOn: true, photoIds: true })
export const crewRequestHandleInput = only<CrewRequestHandleInput>({ reply: true })
import type { MeasurementInput, MeasurementOpeningInput } from './types.ts'
export const measurementInput = only<MeasurementInput>({ name: true, lengthCm: true, widthCm: true, heightCm: true, note: true, openings: true })
export const measurementOpeningInput = only<MeasurementOpeningInput>({ kind: true, widthCm: true, heightCm: true, count: true })
import type { CaseInput } from './types.ts'
export const caseInput = only<CaseInput>({ name: true, clientName: true, clientPhone: true, address: true, areaPing: true, needsPermit: true, permitStage: true, notes: true, warrantyStart: true, warrantyMonths: true, startOn: true, finishOn: true, siteRules: true, offWeekdays: true, workOnHolidays: true, extraOffDates: true, workHours: true, budget: true })
import type { AppointmentReplyInput } from './types.ts'
export const appointmentReplyInput = only<AppointmentReplyInput>({ name: true, status: true, startsOn: true, startsAt: true, message: true, seen: true })
import type { CrewClaimInput, CrewClaimRecordInput, CrewClaimReturnInput } from './types.ts'
export const crewClaimInput = only<CrewClaimInput>({ name: true, amount: true, description: true, photoIds: true, resubmittedFrom: true })
export const crewClaimRecordInput = only<CrewClaimRecordInput>({ amount: true, spentOn: true, payee: true, note: true, paid: true, paidOn: true, expectedPayOn: true, adjustReason: true })
export const crewClaimReturnInput = only<CrewClaimReturnInput>({ reason: true })
import type { ClientIntakeCreateInput, ClientIntakeInput, IntakeLifestyle } from './types.ts'
export const clientIntakeCreateInput = only<ClientIntakeCreateInput>({ label: true, note: true })
const intakeLifestyle = only<IntakeLifestyle>({ adults: true, children: true, elders: true, pets: true, cooking: true, storage: true, keepItems: true, keepNote: true, stylesLiked: true, stylesDisliked: true, styleNote: true })
const clientIntakeFields = only<ClientIntakeInput>({ contactName: true, phone: true, address: true, areaPing: true, budget: true, budgetText: true, houseType: true, spaces: true, finishBy: true, lifestyle: true, photoIds: true, referencePhotoIds: true })
export const clientIntakeInput = (input: ClientIntakeInput) => clientIntakeFields({ ...input, lifestyle: intakeLifestyle(input.lifestyle) })
import type { IntakeMeetingInput, LeadPauseInput } from './types.ts'
export const intakeMeetingInput = only<IntakeMeetingInput>({ meetingOn: true, meetingAt: true })
export const leadPauseInput = only<LeadPauseInput>({ reason: true })
import type { ExtraRevisionInput, ValidUntilInput } from './types.ts'
export const validUntilInput = only<ValidUntilInput>({ validUntil: true })
export const extraRevisionInput = only<ExtraRevisionInput>({ number: true })
import type { CrewNameDismissalInput } from './types.ts'
export const crewNameDismissalInput = only<CrewNameDismissalInput>({ name: true })
import type { CrewClaimBatchRecordInput } from './types.ts'
export const crewClaimBatchRecordInput = only<CrewClaimBatchRecordInput>({ claimIds: true, paid: true, paidOn: true, expectedPayOn: true })
import type { CrewAgreedPayInput } from './types.ts'
export const crewAgreedPayInput = only<CrewAgreedPayInput>({ agreedPay: true, dayRate: true })
import type { ClientTodoDoneInput } from './types.ts'
export const clientTodoDoneInput = only<ClientTodoDoneInput>({ name: true, reply: true, photoIds: true })
import type { TodoAckInput } from './types.ts'
export const todoAckInput = only<TodoAckInput>({ note: true })
import type { CrewPayAckInput } from './types.ts'
export const crewPayAckInput = only<CrewPayAckInput>({ name: true, amount: true, perDay: true })
import type { CrewLaborReportInput, CrewLaborDayInput } from './types.ts'
export const crewLaborReportInput = only<CrewLaborReportInput>({ name: true, workOn: true, workers: true, note: true })
export const crewLaborDayInput = only<CrewLaborDayInput>({ workers: true, note: true })
import type { ClientItemInput, ClientItemStatusInput } from './types.ts'
export const clientItemInput = only<ClientItemInput>({ name: true, quantity: true, specNote: true, neededBy: true, trade: true, status: true, needsSize: true })
export const clientItemStatusInput = only<ClientItemStatusInput>({ status: true })
import type { ClientItemsAskInput, ClientItemSizeInput, ClientItemSizeReplyInput, ClientItemSizesUsedInput, SeenClientItemSizeInput } from './types.ts'
export const clientItemsAskInput = only<ClientItemsAskInput>({ names: true })
export const clientItemSizeInput = only<ClientItemSizeInput>({ plan: true, brandModel: true, widthMm: true, depthMm: true, heightMm: true, voltage: true, seen: true })
export const clientItemSizeReplyInput = only<ClientItemSizeReplyInput>({ plan: true, brandModel: true, widthMm: true, depthMm: true, heightMm: true, voltage: true, photoIds: true, seen: true })
export const seenClientItemSizeInput = only<SeenClientItemSizeInput>({ id: true, seen: true })
const clientItemSizesUsedFields = only<ClientItemSizesUsedInput>({ items: true, used: true })
export function clientItemSizesUsedInput(input: ClientItemSizesUsedInput): ClientItemSizesUsedInput {
  return { ...clientItemSizesUsedFields(input), items: input.items.map(seenClientItemSizeInput) }
}
import type { BeforeAfterOrderInput, BeforeAfterPairInput } from './types.ts'
export const beforeAfterPairInput = only<BeforeAfterPairInput>({ space: true, beforePhotoId: true, afterPhotoId: true })
export const beforeAfterOrderInput = only<BeforeAfterOrderInput>({ pairIds: true })
import type { CatalogPriceAdjustInput } from './types.ts'
export const catalogPriceAdjustInput = only<CatalogPriceAdjustInput>({ trades: true, mode: true, value: true, includeCost: true })
import type { ClientFeedbackInput } from './types.ts'
export const clientFeedbackInput = only<ClientFeedbackInput>({ rating: true, comment: true, displayName: true, consentPhotos: true, consentQuote: true })
import type { InvoiceInfoInput } from './types.ts'
export const invoiceInfoInput = only<InvoiceInfoInput>({ buyerType: true, buyerName: true, taxId: true, carrier: true })
import type { CrewScheduleLaborInput } from './types.ts'
export const crewScheduleLaborInput = only<CrewScheduleLaborInput>({ name: true, workers: true })
import type { HandoverItemInput } from './types.ts'
export const handoverItemInput = only<HandoverItemInput>({ name: true, quantity: true, note: true, photoId: true })
import type { CrewInsuranceInput } from './types.ts'
export const crewInsuranceInput = only<CrewInsuranceInput>({ expiresOn: true, note: true })
import type { StopNoticeInput } from './types.ts'
export const stopNoticeInput = only<StopNoticeInput>({ title: true, startsOn: true, endsOn: true, message: true, caseIds: true })
import type { StopNoticeSentInput } from './types.ts'
export const stopNoticeSentInput = only<StopNoticeSentInput>({ caseId: true, assignmentId: true })
import type { BankStatementInput } from './types.ts'
export const bankStatementInput = only<BankStatementInput>({ text: true })
import type { CrewHandoffHiddenInput } from './types.ts'
export const crewHandoffHiddenInput = only<CrewHandoffHiddenInput>({ hidden: true })
import type { TaskSnoozeInput, TaskSnoozeClearInput } from './types.ts'
export const taskSnoozeInput = only<TaskSnoozeInput>({ taskKey: true, fingerprint: true, until: true })
export const taskSnoozeClearInput = only<TaskSnoozeClearInput>({ taskKey: true, fingerprint: true })
import type { TodoBulkInput, TodoTemplateInput } from './types.ts'
export const todoBulkInput = only<TodoBulkInput>({ titles: true, dueOn: true, dueDates: true, forClient: true })
export const todoTemplateInput = only<TodoTemplateInput>({ name: true, forClient: true, items: true })
import type { ClientRefundInput, ClientRefundDeleteInput } from './types.ts'
export const clientRefundInput = only<ClientRefundInput>({ refundedOn: true, amount: true, method: true, note: true, accountLast5: true })
export const clientRefundDeleteInput = only<ClientRefundDeleteInput>({ reason: true })
import type { CrewDoneConfirmInput, CrewReworkInput, CrewReworkDoneInput } from './types.ts'
export const crewDoneConfirmInput = only<CrewDoneConfirmInput>({ confirmed: true })
export const crewReworkInput = only<CrewReworkInput>({ note: true, photoIds: true })
export const crewReworkDoneInput = only<CrewReworkDoneInput>({ name: true, note: true, photoIds: true })
import type { MaterialOrderInput } from './types.ts'
export const materialOrderInput = only<MaterialOrderInput>({ item: true, vendor: true, note: true, trade: true, orderedOn: true, expectedOn: true, selectionId: true })
import type { TodoTemplateItemInput } from './types.ts'
export const todoTemplateItemInput = only<TodoTemplateItemInput>({ title: true, anchor: true, daysBefore: true })
import type { ClientRefundInvoiceInput } from './types.ts'
export const clientRefundInvoiceInput = only<ClientRefundInvoiceInput>({ creditNoteNo: true, originalInvoiceNo: true })
import type { DrawingReviewInput, DrawingReviewTodosInput } from './types.ts'
export const drawingReviewInput = only<DrawingReviewInput>({ focus: true })
export const drawingReviewTodosInput = only<DrawingReviewTodosInput>({ itemIds: true })
import type { ProposalColor, ProposalInput, ProposalItemInput, ProposalOptionInput, ProposalReactionInput, ProposalReplyInput, ProposalSectionInput, ProposalSelectionItemInput, ProposalSelectionsInput } from './types.ts'
const proposalColor = only<ProposalColor>({ name: true, hex: true })
const proposalItemInput = only<ProposalItemInput>({ photoId: true, title: true, spec: true, reaction: true, cover: true })
const proposalSectionFields = only<ProposalSectionInput>({ name: true, description: true, colors: true, items: true })
const proposalOptionFields = only<ProposalOptionInput>({ name: true, description: true, sections: true })
const proposalFields = only<ProposalInput>({ title: true, designerNote: true, options: true })
const proposalReactionInput = only<ProposalReactionInput>({ itemId: true, reaction: true })
const proposalReplyFields = only<ProposalReplyInput>({ name: true, optionId: true, asksChange: true, comment: true, reactions: true })
const proposalSelectionItemInput = only<ProposalSelectionItemInput>({ itemId: true, name: true, trade: true })
const proposalSelectionsFields = only<ProposalSelectionsInput>({ items: true })
export const proposalSelectionsInput = (input: ProposalSelectionsInput) => proposalSelectionsFields({ items: input.items.map(proposalSelectionItemInput) })
const proposalSectionInput = (section: ProposalSectionInput) =>
  proposalSectionFields({ ...section, colors: section.colors.map(proposalColor), items: section.items.map(proposalItemInput) })
const proposalOptionInput = (option: ProposalOptionInput) => proposalOptionFields({ ...option, sections: option.sections.map(proposalSectionInput) })
export const proposalInput = (input: ProposalInput) => proposalFields({ ...input, options: input.options.map(proposalOptionInput) })
export const proposalReplyInput = (input: ProposalReplyInput) => proposalReplyFields({ ...input, reactions: input.reactions.map(proposalReactionInput) })
import type { DesignAgreementInput, DesignDeliverable, DesignInstallmentInput } from './types.ts'
const designDeliverable = only<DesignDeliverable>({ name: true, count: true, unit: true })
const designInstallmentInput = only<DesignInstallmentInput>({ name: true, percent: true })
const designAgreementFields = only<DesignAgreementInput>({ feeMode: true, areaMilli: true, unitPrice: true, lumpSum: true, taxRate: true, deliverables: true, includedRevisions: true, extraRevisionFee: true, expectedDays: true, terms: true, validUntil: true, creditMode: true, creditPercent: true, creditAmount: true, installments: true })
export const designAgreementInput = (input: DesignAgreementInput) =>
  designAgreementFields({ ...input, deliverables: input.deliverables.map(designDeliverable), installments: input.installments.map(designInstallmentInput) })
import type { MaterialInput } from './types.ts'
export const materialInput = only<MaterialInput>({ trade: true, name: true, spec: true, vendor: true, vendorContact: true, price: true, unit: true, note: true, photoIds: true, leadDays: true })
import type { CrewIssueInput, CrewIssueReplyInput } from './types.ts'
export const crewIssueInput = only<CrewIssueInput>({ name: true, description: true, waiting: true, photoIds: true })
export const crewIssueReplyInput = only<CrewIssueReplyInput>({ reply: true })
import type { SelectionChangeOrderInput, SelectionPriceSettledInput, SelectionReplyInput, SelectionTakeBackInput } from './types.ts'
export const selectionReplyInput = only<SelectionReplyInput>({ selectionId: true, none: true, comment: true })
export const selectionTakeBackInput = only<SelectionTakeBackInput>({ name: true })
export const selectionChangeOrderInput = only<SelectionChangeOrderInput>({ selectionIds: true })
export const selectionPriceSettledInput = only<SelectionPriceSettledInput>({ selectionIds: true, settled: true })
import type { DesignDatesSeenInput, DesignStepInput, DesignStepsDoneInput, DesignStepSkipInput, DesignStepsStartInput, DesignStepUpdateInput, SeenDesignDate } from './types.ts'
export const designStepsStartInput = only<DesignStepsStartInput>({ startOn: true })
export const designStepInput = only<DesignStepInput>({ name: true, dueOn: true, kind: true, done: true })
export const designStepUpdateInput = only<DesignStepUpdateInput>({ name: true, dueOn: true, shiftLater: true })
export const designStepsDoneInput = only<DesignStepsDoneInput>({ stepIds: true, done: true })
export const designStepSkipInput = only<DesignStepSkipInput>({ skipped: true })
const seenDesignDate = only<SeenDesignDate>({ stepId: true, dueOn: true })
const designDatesSeenFields = only<DesignDatesSeenInput>({ dates: true })
export const designDatesSeenInput = (input: DesignDatesSeenInput) => designDatesSeenFields({ dates: input.dates.map(seenDesignDate) })
import type { PaymentOutlookInput } from './types.ts'
import type { ConstructionFinishedInput, CrewPhotoItemPhotosInput, CrewPhotoItemWaivedInput, NoVisitNeededInput, PhotoListInput } from './types.ts'
import type { WorkStandardListInput } from './types.ts'
export const workStandardListInput = only<WorkStandardListInput>({ trade: true, lines: true })
export const photoListInput = only<PhotoListInput>({ trade: true, names: true })
export const crewPhotoItemPhotosInput = only<CrewPhotoItemPhotosInput>({ photoIds: true })
export const paymentOutlookInput = only<PaymentOutlookInput>({ hidden: true })
export const constructionFinishedInput = only<ConstructionFinishedInput>({ finished: true })
export const noVisitNeededInput = only<NoVisitNeededInput>({ trade: true })

export const crewPhotoItemWaivedInput = only<CrewPhotoItemWaivedInput>({ waived: true })
import type { DrawingViewInput } from './types.ts'
export const drawingViewInput = only<DrawingViewInput>({ name: true, documentId: true })
import type { SelectionCrewSuppliedInput, SelectionDecideByInput, SelectionLeadDaysInput, SelectionOrderInput, SelectionOrdersInput } from './types.ts'
const selectionOrderInput = only<SelectionOrderInput>({ selectionId: true, vendor: true, note: true })
const selectionOrdersFields = only<SelectionOrdersInput>({ orders: true, crewSupplied: true })
export const selectionOrdersInput = (input: SelectionOrdersInput) => selectionOrdersFields({ ...input, orders: input.orders.map(selectionOrderInput) })
export const selectionCrewSuppliedInput = only<SelectionCrewSuppliedInput>({ selectionIds: true, supplied: true })
export const selectionLeadDaysInput = only<SelectionLeadDaysInput>({ leadDays: true, vendor: true })
export const selectionDecideByInput = only<SelectionDecideByInput>({ decideBy: true, leadDays: true })
import type { MilestoneInput } from './types.ts'
export const milestoneInput = only<MilestoneInput>({ name: true, amount: true, percentMilli: true })
import type { EstimateInput, EstimateLineInput } from './types.ts'
const estimateLineInput = only<EstimateLineInput>({ name: true, included: true, low: true, high: true, basis: true, cases: true })
const estimateFields = only<EstimateInput>({ areaMilli: true, houseType: true, level: true, taxRate: true, lines: true, raises: true, lowers: true })
export const estimateInput = (input: EstimateInput) => estimateFields({ ...input, lines: input.lines.map(estimateLineInput) })
import type { AskNeedsChangeInput, ConfirmNeedsInput, ListNoteInput, NeedAdditionInput, NeedInput, NeedsInput, NeedStatusInput } from './types.ts'
export const needInput = only<NeedInput>({ space: true, text: true, priority: true, sourceKey: true })
const needsFields = only<NeedsInput>({ needs: true })
export const needsInput = (input: NeedsInput) => needsFields({ needs: input.needs.map(needInput) })
export const needStatusInput = only<NeedStatusInput>({ status: true, reason: true })
const listNoteInput = only<ListNoteInput>({ id: true, note: true })
const needAdditionInput = only<NeedAdditionInput>({ space: true, text: true, priority: true })
const confirmNeedsFields = only<ConfirmNeedsInput>({ name: true, seen: true, notes: true, added: true })
export const confirmNeedsInput = (input: ConfirmNeedsInput) =>
  confirmNeedsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(needAdditionInput) })
const askNeedsChangeFields = only<AskNeedsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })
export const askNeedsChangeInput = (input: AskNeedsChangeInput) =>
  askNeedsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(needAdditionInput) })

import type { AskCabinetsChangeInput, AskOutletsChangeInput, CabinetAdditionInput, CabinetInput, CabinetsInput, ConfirmCabinetsInput, ConfirmOutletsInput, CrewChangesSeenInput, OutletAdditionInput, OutletInput, OutletsInput, SurfaceFinishInput, SurfaceInput, SurfacesInput } from './types.ts'
export const outletInput = only<OutletInput>({ space: true, kind: true, quantity: true, heightCm: true, purpose: true, note: true })
const outletsFields = only<OutletsInput>({ outlets: true })
export const outletsInput = (input: OutletsInput) => outletsFields({ outlets: input.outlets.map(outletInput) })
export const crewChangesSeenInput = only<CrewChangesSeenInput>({ seen: true })
const outletAdditionInput = only<OutletAdditionInput>({ space: true, purpose: true })
const confirmOutletsFields = only<ConfirmOutletsInput>({ name: true, seen: true, notes: true, added: true })
export const confirmOutletsInput = (input: ConfirmOutletsInput) =>
  confirmOutletsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(outletAdditionInput) })
const askOutletsChangeFields = only<AskOutletsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })
export const askOutletsChangeInput = (input: AskOutletsChangeInput) =>
  askOutletsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(outletAdditionInput) })

export const cabinetInput = only<CabinetInput>({ space: true, name: true, kind: true, form: true, widthCm: true, depthCm: true, heightCm: true, toCeiling: true, door: true, board: true, hardware: true, interior: true, note: true })
const cabinetsFields = only<CabinetsInput>({ cabinets: true })
export const cabinetsInput = (input: CabinetsInput) => cabinetsFields({ cabinets: input.cabinets.map(cabinetInput) })
const surfaceFinishInput = only<SurfaceFinishInput>({ part: true, widthCm: true, heightCm: true, selectionId: true, material: true, wastePercent: true, skipped: true })
const surfaceFields = only<SurfaceInput>({ space: true, surface: true, finishes: true })
const surfaceInput = (input: SurfaceInput) => surfaceFields({ ...input, finishes: input.finishes.map(surfaceFinishInput) })
const surfacesFields = only<SurfacesInput>({ surfaces: true })
export const surfacesInput = (input: SurfacesInput) => surfacesFields({ surfaces: input.surfaces.map(surfaceInput) })
const cabinetAdditionInput = only<CabinetAdditionInput>({ space: true, name: true })
const confirmCabinetsFields = only<ConfirmCabinetsInput>({ name: true, seen: true, notes: true, added: true })
export const confirmCabinetsInput = (input: ConfirmCabinetsInput) =>
  confirmCabinetsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(cabinetAdditionInput) })
const askCabinetsChangeFields = only<AskCabinetsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })
export const askCabinetsChangeInput = (input: AskCabinetsChangeInput) =>
  askCabinetsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(cabinetAdditionInput) })
import type { UnneededItemsInput } from './types.ts'
export const unneededItemsInput = only<UnneededItemsInput>({ keys: true, unneeded: true })

import type { CrewLinePriceInput, CrewPriceAskInput, CrewPriceCrewsInput, CrewPriceLineInput, CrewPriceQuantitiesInput, CrewPriceQuantity, CrewPriceReplyInput, CrewPriceSeen, CrewPriceSeenInput, CrewPriceUseInput } from './types.ts'
const crewPriceLineInput = only<CrewPriceLineInput>({ name: true, spec: true, space: true, unit: true, quantityMilli: true, selectionId: true })
const crewPriceAskFields = only<CrewPriceAskInput>({ trade: true, location: true, note: true, lines: true, crewContactIds: true })
export const crewPriceAskInput = (input: CrewPriceAskInput) => crewPriceAskFields({ ...input, lines: input.lines.map(crewPriceLineInput) })
export const crewPriceCrewsInput = only<CrewPriceCrewsInput>({ crewContactIds: true })
const crewPriceQuantity = only<CrewPriceQuantity>({ id: true, unit: true, quantityMilli: true, selectionId: true })
const crewPriceQuantitiesFields = only<CrewPriceQuantitiesInput>({ lines: true })
export const crewPriceQuantitiesInput = (input: CrewPriceQuantitiesInput) => crewPriceQuantitiesFields({ lines: input.lines.map(crewPriceQuantity) })
const crewPriceSeen = only<CrewPriceSeen>({ id: true, revision: true })
const crewPriceSeenFields = only<CrewPriceSeenInput>({ quotes: true })
export const crewPriceSeenInput = (input: CrewPriceSeenInput) => crewPriceSeenFields({ quotes: input.quotes.map(crewPriceSeen) })
export const crewPriceUseInput = only<CrewPriceUseInput>({ revision: true, used: true })
const crewLinePriceInput = only<CrewLinePriceInput>({ lineId: true, unitPrice: true, declined: true })
const crewPriceReplyFields = only<CrewPriceReplyInput>({ mode: true, lines: true, lumpSum: true, withMaterials: true, validUntil: true, remark: true, submit: true, seen: true })
export const crewPriceReplyInput = (input: CrewPriceReplyInput) => crewPriceReplyFields({ ...input, lines: input.lines.map(crewLinePriceInput) })
import type { CrewWorkOrderInput, CrewWorkOrderObjectionInput, CrewWorkOrderSkipInput, WorkOrderConfirmInput, WorkOrderLine, WorkOrderStage } from './types.ts'
const workOrderLineInput = only<WorkOrderLine>({ name: true, space: true, unit: true, quantityMilli: true, unitPrice: true, sourceKey: true, changeOrderNumber: true })
const workOrderStageInput = only<WorkOrderStage>({ at: true, percent: true })
const crewWorkOrderFields = only<CrewWorkOrderInput>({ extra: true, basedOn: true, mode: true, lines: true, lumpSum: true, withMaterials: true, startsOn: true, endsOn: true, payment: true, payStages: true, paymentNote: true, note: true })
export const crewWorkOrderInput = (input: CrewWorkOrderInput) => crewWorkOrderFields({ ...input, lines: input.lines.map(workOrderLineInput), payStages: input.payStages?.map(workOrderStageInput) })
export const crewWorkOrderSkipInput = only<CrewWorkOrderSkipInput>({ sourceKeys: true })
export const crewWorkOrderObjectionInput = only<CrewWorkOrderObjectionInput>({ name: true, reason: true })
export const workOrderConfirmInput = only<WorkOrderConfirmInput>({ name: true })
import type { AgendaLineInput, AgendaOwnLineInput, AgendaPick, AgendaPicksInput } from './types.ts'
export const agendaOwnLineInput = only<AgendaOwnLineInput>({ title: true })
export const agendaLineInput = only<AgendaLineInput>({ key: true, title: true, outcome: true, decision: true, move: true })
export const agendaPick = only<AgendaPick>({ key: true, title: true })
export const agendaPicksInput = only<AgendaPicksInput>({ lines: true, picked: true })
import type { DesignStageSkipInput } from './types.ts'
export const designStageSkipInput = only<DesignStageSkipInput>({ step: true, skipped: true })
import type { ConstructionContractInput, ContractClause } from './types.ts'
const contractClause = only<ContractClause>({ title: true, body: true })
const constructionContractFields = only<ConstructionContractInput>({ reviewDays: true, payDays: true, delayBasisPoints: true, delayCapPercent: true, clientAddress: true, clauses: true })
export const constructionContractInput = (input: ConstructionContractInput) => constructionContractFields({ ...input, clauses: input.clauses.map(contractClause) })
import type { FirstMeetingAnswer, FirstMeetingApplyInput, FirstMeetingQuestionInput, FirstMeetingRetireInput } from './types.ts'
export const firstMeetingAnswerInput = only<FirstMeetingAnswer>({ key: true, picked: true, value: true, note: true, skipped: true })
export const firstMeetingQuestionInput = only<FirstMeetingQuestionInput>({ text: true })
export const firstMeetingRetireInput = only<FirstMeetingRetireInput>({ retired: true })
const firstMeetingApplyFields = only<FirstMeetingApplyInput>({ needs: true, budget: true, areaPing: true, startOn: true, finishOn: true })
export const firstMeetingApplyInput = (input: FirstMeetingApplyInput) => firstMeetingApplyFields({ ...input, needs: input.needs.map(needInput) })
import type { TransferBatchInput } from './types.ts'
export const transferBatchInput = only<TransferBatchInput>({ amount: true, paidOn: true, accountLast5: true, parts: true })
import type { CaseCoverInput } from './types.ts'
export const caseCoverInput = only<CaseCoverInput>({ photoId: true })
import type { InspirationBatchInput, InspirationFromPhotoInput, InspirationInput, InspirationPicksInput, InspirationTagsInput } from './types.ts'
export const inspirationInput = only<InspirationInput>({ room: true, styles: true, note: true, source: true, favourite: true })
export const inspirationBatchInput = only<InspirationBatchInput>({ photoIds: true, room: true, styles: true, note: true, source: true })
export const inspirationTagsInput = only<InspirationTagsInput>({ ids: true, room: true, styles: true })
export const inspirationFromPhotoInput = only<InspirationFromPhotoInput>({ room: true })
export const inspirationPicksInput = only<InspirationPicksInput>({ ids: true })
import type { PlanPinChangeInput, PlanPinInput } from './types.ts'
export const planPinInput = only<PlanPinInput>({ kind: true, itemId: true, note: true, x: true, y: true })
export const planPinChangeInput = only<PlanPinChangeInput>({ note: true, x: true, y: true })
import type { ProposalInPersonChoiceInput, ProposalInPersonMarkInput } from './types.ts'
export const proposalInPersonMarkInput = only<ProposalInPersonMarkInput>({ itemId: true, reaction: true })
export const proposalInPersonChoiceInput = only<ProposalInPersonChoiceInput>({ optionId: true })
import type { QuickRecordInput, SiteLogInput } from './types.ts'
export const siteLogInput = only<SiteLogInput>({ logDate: true, summary: true, concealedWork: true, photoIds: true, stopReason: true, crews: true, captions: true })
export const quickRecordInput = only<QuickRecordInput>({ key: true, siteLog: true, expense: true, todo: true, punchItem: true, spotPhoto: true, punchRoom: true, punchRecheck: true, photoDimensions: true, photoItem: true })
import type { CrewShiftInput, CrewShiftUndoInput, ShiftNoticeInput } from './types.ts'
const crewShiftFields = only<CrewShiftInput>({ startsOn: true, endsOn: true, picked: true, version: true, finishOn: true, finishReason: true, reason: true, visit: true })
export const crewShiftInput = (input: CrewShiftInput) => crewShiftFields({ ...input, visit: input.visit && crewAssignmentInput(input.visit) })
export const crewShiftUndoInput = only<CrewShiftUndoInput>({ key: true })
export const shiftNoticeInput = only<ShiftNoticeInput>({ key: true, sent: true, done: true })
import type { FirstMeetingPhoto, FirstMeetingPhotosInput } from './types.ts'
export const firstMeetingPhotoInput = only<FirstMeetingPhoto>({ inspirationId: true, reaction: true })
const firstMeetingPhotosFields = only<FirstMeetingPhotosInput>({ photos: true, replace: true, stylesLiked: true, stylesDisliked: true, needs: true })
export const firstMeetingPhotosInput = (input: FirstMeetingPhotosInput) => firstMeetingPhotosFields({ ...input, photos: input.photos.map(firstMeetingPhotoInput), needs: input.needs.map(needInput) })
import type { ClientPhotoInput } from './types.ts'
export const clientPhotoInput = only<ClientPhotoInput>({ photoId: true, documentId: true })
import type { PhotoSpotInput, PhotoSpotNameInput, PhotoSpotPhotoInput, SpotPhotoInput } from './types.ts'
export const spotPhotoInput = only<SpotPhotoInput>({ spotId: true, name: true, photoId: true, takenOn: true })
export const photoSpotInput = only<PhotoSpotInput>({ name: true, photoId: true })
export const photoSpotNameInput = only<PhotoSpotNameInput>({ name: true })
export const photoSpotPhotoInput = only<PhotoSpotPhotoInput>({ photoId: true })
import type { AgendaMinutesInput, SelectionInPersonInput } from './types.ts'
export const agendaMinutesInput = only<AgendaMinutesInput>({ changes: true })
export const selectionInPersonInput = only<SelectionInPersonInput>({ chosen: true })
import type { ClientCoverInput } from './types.ts'
export const clientCoverInput = only<ClientCoverInput>({ title: true, words: true, captionPhotoId: true, caption: true })
import type { WeeklyReportInput, WeeklyReportPhotoInput, WeeklyReportReminderInput } from './types.ts'
export const weeklyReportPhotoInput = only<WeeklyReportPhotoInput>({ photoId: true, beforePhotoId: true, caption: true })
const weeklyReportFields = only<WeeklyReportInput>({ photos: true, words: true, done: true, progress: true, coming: true, asks: true })
export const weeklyReportInput = (input: WeeklyReportInput) => weeklyReportFields({ ...input, photos: input.photos.map(weeklyReportPhotoInput) })
export const weeklyReportReminderInput = only<WeeklyReportReminderInput>({ off: true })
import type { ScheduleDraftInput } from './types.ts'
const scheduleDraftFields = only<ScheduleDraftInput>({ visits: true })
export const scheduleDraftInput = (input: ScheduleDraftInput) => scheduleDraftFields({ visits: input.visits.map(crewAssignmentInput) })
import type { PunchRecheckInput, PunchRoomInput } from './types.ts'
export const punchRoomInput = only<PunchRoomInput>({ room: true, clear: true })
export const punchRecheckInput = only<PunchRecheckInput>({ itemId: true, passed: true, note: true, photoIds: true, mark: true })
import type { CancelAcceptanceInput } from './types.ts'
export const cancelAcceptanceInput = only<CancelAcceptanceInput>({ reason: true })
import type { DefectAcceptancesInput, DefectAcceptInput, DefectDeclineInput, DefectReportInput } from './types.ts'
export const defectReportInput = only<DefectReportInput>({ key: true, location: true, description: true, name: true, photoIds: true, mark: true })
export const defectAcceptInput = only<DefectAcceptInput>({ id: true, location: true, description: true, trade: true })
const defectAcceptancesFields = only<DefectAcceptancesInput>({ items: true })
export const defectAcceptancesInput = (input: DefectAcceptancesInput) => defectAcceptancesFields({ items: input.items.map(defectAcceptInput) })
export const defectDeclineInput = only<DefectDeclineInput>({ reply: true })
import type { CrewDatesTold, CrewDatesToldInput, CrewDatesUntoldInput, CrewWeekLinksInput } from './types.ts'
export const crewWeekLinksInput = only<CrewWeekLinksInput>({ from: true })
export const crewDatesTold = only<CrewDatesTold>({ id: true, startsOn: true, endsOn: true })
const crewDatesToldFields = only<CrewDatesToldInput>({ visits: true })
export const crewDatesToldInput = (input: CrewDatesToldInput) => crewDatesToldFields({ visits: input.visits.map(crewDatesTold) })
export const crewDatesUntoldInput = only<CrewDatesUntoldInput>({ visitIds: true, sentAt: true })
import type { CashBalanceInput } from './types.ts'
export const cashBalanceInput = only<CashBalanceInput>({ amount: true, fromPhone: true })
import type { CrewMemoInput } from './types.ts'
export const crewMemoInput = only<CrewMemoInput>({ memo: true })
import type { StudioCostInput, StudioCostMonthInput } from './types.ts'
export const studioCostInput = only<StudioCostInput>({ name: true, amount: true, day: true, everyMonths: true, fromMonth: true, lastMonth: true })
export const studioCostMonthInput = only<StudioCostMonthInput>({ amount: true })
import type { VisitsCalledOffInput } from './types.ts'
export const visitsCalledOffInput = only<VisitsCalledOffInput>({ visitIds: true })
import type { DefectAnswersToldInput } from './types.ts'
export const defectAnswersToldInput = only<DefectAnswersToldInput>({ ids: true })
import type { MaterialOrderAsk, MaterialOrdersAskedInput } from './types.ts'
const materialOrderAsk = only<MaterialOrderAsk>({ id: true, askedOn: true })
const materialOrdersAskedFields = only<MaterialOrdersAskedInput>({ orders: true })
export const materialOrdersAskedInput = (input: MaterialOrdersAskedInput) => materialOrdersAskedFields({ orders: input.orders.map(materialOrderAsk) })
import type { StudioPatch } from './types.ts'
export const studioPatch = only<StudioPatch>({ name: true, phone: true, lineId: true, taxId: true, address: true, bankName: true, bankAccount: true, accountName: true, targetMarginPercent: true, issuesInvoices: true, quoteValidDays: true, color: true, messageStyle: true })
import type { StandInChoiceInput, StandInPhoneInput, StandInToldInput, VisitAnswerInput, VisitAnswersSeenInput, VisitAsksInput } from './types.ts'
export const visitAsksInput = only<VisitAsksInput>({ crewContactIds: true })
export const visitAnswersSeenInput = only<VisitAnswersSeenInput>({ until: true })
export const standInChoiceInput = only<StandInChoiceInput>({ askId: true, contactId: true })
export const standInPhoneInput = only<StandInPhoneInput>({ contactId: true, answer: true })
export const standInToldInput = only<StandInToldInput>({ askIds: true, before: true })
export const visitAnswerInput = only<VisitAnswerInput>({ answer: true, startsOn: true, note: true })
import type { ProposalOpinionInput, SelectionOpinionInput } from './types.ts'
export const selectionOpinionInput = only<SelectionOpinionInput>({ member: true, seen: true, liked: true, comment: true })
const proposalOpinionFields = only<ProposalOpinionInput>({ member: true, liked: true, reactions: true, comment: true })
export const proposalOpinionInput = (input: ProposalOpinionInput) => proposalOpinionFields({ ...input, reactions: input.reactions.map(proposalReactionInput) })
import type { DimensionLine, PhotoDimensionsCopyInput, PhotoDimensionsInput } from './types.ts'
export const dimensionLine = only<DimensionLine>({ id: true, fromX: true, fromY: true, toX: true, toY: true, lengthCm: true, label: true })
const photoDimensionsFields = only<PhotoDimensionsInput>({ photoId: true, space: true, lines: true, removed: true, measurePhoto: true })
export const photoDimensionsInput = (input: PhotoDimensionsInput) => photoDimensionsFields({ ...input, lines: input.lines.map(dimensionLine) })
export const photoDimensionsCopyInput = only<PhotoDimensionsCopyInput>({ fromPhotoId: true })

import type { AskLightsChangeInput, ConfirmLightsInput, LightAdditionInput, LightInput, LightsInput } from './types.ts'
export const lightInput = only<LightInput>({ space: true, kind: true, quantity: true, lengthCm: true, watts: true, kelvin: true, purpose: true, model: true, hole: true, note: true })
const lightsFields = only<LightsInput>({ lights: true })
export const lightsInput = (input: LightsInput) => lightsFields({ lights: input.lights.map(lightInput) })
const lightAdditionInput = only<LightAdditionInput>({ space: true, purpose: true })
const confirmLightsFields = only<ConfirmLightsInput>({ name: true, seen: true, notes: true, added: true })
export const confirmLightsInput = (input: ConfirmLightsInput) =>
  confirmLightsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(lightAdditionInput) })
const askLightsChangeFields = only<AskLightsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })
export const askLightsChangeInput = (input: AskLightsChangeInput) =>
  askLightsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(lightAdditionInput) })
import type { CrewBankAccount, PayoutExpense, PayoutPaidInput, PayoutsFinishInput, PayoutsInput } from './types.ts'
export const crewBankAccount = only<CrewBankAccount>({ bankCode: true, bankName: true, accountNo: true, holder: true })
export const payoutExpense = only<PayoutExpense>({ id: true, amount: true })
export const payoutsInput = ({ expenses }: PayoutsInput): PayoutsInput => only<PayoutsInput>({ expenses: true })({ expenses: expenses.map(payoutExpense) })
export const payoutPaidInput = only<PayoutPaidInput>({ paidOn: true, byCash: true })
export const payoutsFinishInput = only<PayoutsFinishInput>({ ids: true })
import type { LaterItemInput, LaterItemsInput } from './types.ts'
export const laterItemInput = only<LaterItemInput>({ key: true, left: true, item: true })
export const laterItemsInput = only<LaterItemsInput>({ batch: true, taxRate: true, items: true })
import type { LearnCostItem, LearnCostsInput, UnlearnCostsInput } from './caseLookback.ts'
export const learnCostItem = only<LearnCostItem>({ id: true, from: true, to: true })
export const learnCostsInput = only<LearnCostsInput>({ trade: true, items: true })
export const unlearnCostsInput = only<UnlearnCostsInput>({ trade: true })
import type { PhotoItemShotInput } from './types.ts'
export const photoItemShotInput = only<PhotoItemShotInput>({ itemId: true, photoId: true })
import type { BorrowedExtendInput, BorrowedPieceInput, BorrowedReturnInput, BorrowedSampleInput, BorrowedSamplesInput } from './types.ts'
export const borrowedPieceInput = only<BorrowedPieceInput>({ name: true, photoId: true })
const borrowedSamplesFields = only<BorrowedSamplesInput>({ vendor: true, returnOn: true, caseId: true, selectionId: true, materialId: true, samples: true })
export const borrowedSamplesInput = (input: BorrowedSamplesInput) => borrowedSamplesFields({ ...input, samples: input.samples.map(borrowedPieceInput) })
export const borrowedSampleInput = only<BorrowedSampleInput>({ vendor: true, returnOn: true, caseId: true, selectionId: true, materialId: true, name: true, photoId: true })
export const borrowedReturnInput = only<BorrowedReturnInput>({ ids: true, returned: true })
export const borrowedExtendInput = only<BorrowedExtendInput>({ ids: true, returnOn: true })
import type { VendorAsk, VendorCheckInput, VendorCheckLineInput, VendorCheckPayInput } from './types.ts'
export const vendorAsk = only<VendorAsk>({ what: true, amount: true, on: true })
export const vendorCheckLineInput = only<VendorCheckLineInput>({ expenseId: true, ticked: true, vendorAmount: true })
const vendorCheckFields = only<VendorCheckInput>({ vendor: true, month: true, total: true, lines: true, asks: true })
export const vendorCheckInput = (input: VendorCheckInput) => vendorCheckFields({ ...input, lines: input.lines.map(vendorCheckLineInput), asks: input.asks.map(vendorAsk) })
const vendorCheckPayFields = only<VendorCheckPayInput>({ vendor: true, month: true, total: true, paidOn: true, method: true, expenses: true })
export const vendorCheckPayInput = (input: VendorCheckPayInput) => vendorCheckPayFields({ ...input, expenses: input.expenses.map(payoutExpense) })
import type { PhoneAgreementInput } from './types.ts'
export const phoneAgreementInput = only<PhoneAgreementInput>({ visitId: true, contactId: true, kind: true, text: true })
