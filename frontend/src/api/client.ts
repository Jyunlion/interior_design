import type {
  AgreedDesign,
  FinalDesign,
  AnnualSummary,
  PayeeAnnual,
  YearEndCheck,
  CrewDoneInput,
  CrewRescheduleInput,
  BackupStatus,
  FinishChange,
  Activity,
  Case,
  CaseCoverChoices,
  DesignOverview,
  CaseInput,
  CatalogInput,
  CatalogItem,
  Expense,
  ExpenseInput,
  ChangeOrder,
  ChangeOrderBilling,
  ChangeOrderInput,
  Crew,
  CrewLastPay,
  CaseCrewPrices,
  CrewPriceAskInput,
  CrewPriceQuantity,
  CrewPriceReplyInput,
  CrewPriceSeen,
  CaseCrewAssignment,
  CoverHold,
  CrewAssignment,
  CrewAssignmentInput,
  CrewContact,
  CrewContactDetail,
  CrewStatementShare,
  CrewScheduleShare,
  CrewContactInput,
  CrewImportResult,
  LineDay,
  LineDigest,
  LineImportResult,
  LineItem,
  LineMessage,
  MilestoneInput,
  PaymentMilestone,
  SettlementOverview,
  SettlementRecord,
  Payments,
  CaseDocument,
  CaseProfit,
  LinkOpen,
  MeetingInput,
  MeetingNote,
  DesignAgreement,
  DesignAgreementInput,
  Proposal,
  ProposalInput,
  ProposalItemInput,
  ProposalReplyInput,
  ProposalSelection,
  ProposalSelectionsInput,
  DocumentTradesInput,
  DocumentUpload,
  Photo,
  PunchItem,
  PunchItemInput,
  RepairInput,
  RepairRequest,
  Quote,
  QuoteSource,
  Payable,
  ReceivablesOverview,
  UninvoicedPayment,
  TaxPeriodReport,
  CashFlow,
  MonthlyReport,
  ShareView,
  ShareClosing,
  ShareTodosLeft,
  NewSelectionInput,
  Selection,
  SelectionDecision,
  SelectionInput,
  SelectionTradeInput,
  Todo,
  CaseClientTodo,
  TodoInput,
  SiteLog,
  SiteLogInput,
  StopDays,
  SiteLogPhrase,
  SiteLogPhraseInput,
  Studio,
  StudioLogo,
  CareGuide,
  CareGuideInput,
  TodoBulkInput,
  TodoBulkResult,
  TodoTemplate,
  TodoTemplateInput,
  WarrantyItem,
  WarrantyItemInput,
  CalendarFeed,
  SearchResults,
} from './types.ts'
import { isRetryableStatus, networkErrorMessage } from '../lib/network.ts'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { crewInsuranceInput } from './inputs.ts'
import { askCabinetsChangeInput, askNeedsChangeInput, askOutletsChangeInput, cabinetInput, cabinetsInput, confirmCabinetsInput, confirmNeedsInput, confirmOutletsInput, crewChangesSeenInput, needInput, needsInput, needStatusInput, outletInput, outletsInput, surfacesInput } from './inputs.ts'
import { crewPriceAskInput, crewPriceCrewsInput, crewPriceQuantitiesInput, crewPriceReplyInput, crewPriceSeenInput, crewPriceUseInput } from './inputs.ts'
import { crewWorkOrderInput, crewWorkOrderObjectionInput, crewWorkOrderSkipInput, workOrderConfirmInput } from './inputs.ts'
import type { CrewWorkOrderDraft, CrewWorkOrderInput, CrewWorkOrderObjectionInput } from './types.ts'
import type { AskCabinetsChangeInput, AskNeedsChangeInput, AskOutletsChangeInput, CabinetInput, CabinetList, ConfirmCabinetsInput, ConfirmNeedsInput, ConfirmOutletsInput, NeedInput, NeedList, NeedStatusInput, OutletInput, OutletList, ListSource, SurfaceInput, SurfaceSchedule } from './types.ts'
import type { DesignStageStepKey } from './types.ts'
import { caseCoverInput, designStageSkipInput, designDatesSeenInput, designStepInput, designStepsDoneInput, designStepSkipInput, designStepsStartInput, designStepUpdateInput } from './inputs.ts'
import type { DesignSchedule, DesignStepInput, DesignStepUpdateInput, SeenDesignDate } from './types.ts'
import type { StopNotice, StopNoticeInput, StopNoticeSentInput } from './types.ts'
import type { CrewInsuranceInput, ScheduledCrew } from './types.ts'
import type { AdvanceBillInput, ClientRequest, ClientRequestInput } from './types.ts'
import { advanceBillInput, clientRequestInput, clientRequestReplyInput, crewScheduleLaborInput } from './inputs.ts'
import type { CrewScheduleLaborInput } from './types.ts'
import type { QuoteBundle, QuoteBundleInput, QuoteBundleItems } from './types.ts'
import { quoteBundleInput, quoteBundleNameInput } from './inputs.ts'
import { milestoneInput, milestoneTriggerInput } from './inputs.ts'
import type { MilestoneTriggerInput } from './types.ts'
import { careGuideInput } from './inputs.ts'
import { documentTradesInput, drawingReviewInput, drawingReviewTodosInput, drawingViewInput } from './inputs.ts'
import type { CaseDrawingViews, DrawingViewInput } from './types.ts'
import type { CaseDrawingReviews, DrawingReview, DrawingReviewInput, DrawingReviewTodosInput } from './types.ts'
import { todoBulkInput, todoTemplateInput, todoTemplateItemInput } from './inputs.ts'
import { stopNoticeInput, stopNoticeSentInput } from './inputs.ts'
import { bankStatementInput } from './inputs.ts'
import type { BankStatementMatch } from './types.ts'
import type { ExpenseStatementMatch } from './types.ts'
import type { TaskSnooze, TaskSnoozeClearInput, TaskSnoozeInput } from './types.ts'
import type { OpenOverpayments } from './types.ts'
import { crewNameDismissalInput } from './inputs.ts'
import { taskSnoozeClearInput, taskSnoozeInput } from './inputs.ts'
import { crewLeftoverInput, crewUnfinishedResolveInput } from './inputs.ts'
import { crewHandoffHiddenInput } from './inputs.ts'
import type { CrewHandoffHiddenInput } from './types.ts'
import { crewDoneConfirmInput, crewReworkDoneInput, crewReworkInput } from './inputs.ts'
import type { CrewDoneConfirmInput, CrewReworkDoneInput, CrewReworkInput } from './types.ts'
import { crewAgreedPayInput } from './inputs.ts'
import { punchDispatchInput, punchFixInput } from './inputs.ts'
import { crewRequestHandleInput, crewRequestInput } from './inputs.ts'
import type { CrewRequest, CrewRequestInput } from './types.ts'
import { crewIssueInput, crewIssueReplyInput } from './inputs.ts'
import type { CrewIssue, CrewIssueInput } from './types.ts'
import { paymentOutlookInput } from './inputs.ts'
import { constructionFinishedInput, crewPhotoItemPhotosInput, crewPhotoItemWaivedInput, noVisitNeededInput, photoListInput } from './inputs.ts'
import { workStandardListInput } from './inputs.ts'
import type { WorkStandardList, WorkStandardListInput } from './types.ts'
import type { ConcealedPhotoGroup, CrewPhotoItem, PhotoList, PhotoListInput } from './types.ts'
import { crewClaimBatchRecordInput, crewClaimInput, crewClaimRecordInput, crewClaimReturnInput } from './inputs.ts'
import type { CrewClaim, CrewClaimBatchRecordInput, CrewClaimInput, CrewClaimRecordInput } from './types.ts'
import type { PunchDispatch, PunchFixInput } from './types.ts'
import { createQuoteInput } from './inputs.ts'
import { clientRefundDeleteInput, clientRefundInput, clientRefundInvoiceInput } from './inputs.ts'
import type { ClientRefund, ClientRefundInput, ClientRefundInvoiceInput } from './types.ts'
import { invoiceInfoInput } from './inputs.ts'
import type { InvoiceInfoInput } from './types.ts'
import type { CreateQuoteInput } from './types.ts'
import type { CrewLeftoverInput, CrewUnfinishedResolveInput } from './types.ts'
import type { CrewMessageItem, CrewSelectionCount } from './types.ts'
import type { CrewAgreedPaySaved } from './types.ts'
import { transferBatchInput, transferReportDismissInput, transferReportInput } from './inputs.ts'
import { crewStatementReplyInput } from './inputs.ts'
import { caseInput } from './inputs.ts'
import type { ClientIntake, ClientIntakeCreateInput, ClientIntakeInput, ClientIntakeShare } from './types.ts'
import { clientIntakeCreateInput, clientIntakeInput } from './inputs.ts'
import { agendaLineInput, agendaOwnLineInput, agendaPick, agendaPicksInput } from './inputs.ts'
import type { AgendaLineInput, AgendaPick, MeetingAgenda } from './types.ts'
import { intakeMeetingInput, leadPauseInput } from './inputs.ts'
import { estimateInput } from './inputs.ts'
import { unneededItemsInput } from './inputs.ts'
import type { QuoteUsualItems, UnneededItemsInput } from './types.ts'
import type { CaseEstimates, Estimate, EstimateInput, EstimateSuggestion } from './types.ts'
import type { IntakeMeetingInput, LeadBoard, LeadKind, StaleLead } from './types.ts'
import type { TransferBatchDismissal, TransferBatchInput, TransferBatchResult, TransferReportInput } from './types.ts'
import type { CrewStatementReplyInput } from './types.ts'
import { paymentDueInput, paymentInput } from './inputs.ts'
import type { PaymentInput } from './types.ts'
import { paymentRecordDeleteInput, paymentRecordUpdateInput } from './inputs.ts'
import { markExpensesPaidInput } from './inputs.ts'
import { depositInput, depositRefundInput } from './inputs.ts'
import type { Deposit, DepositInput, DepositRefundInput } from './types.ts'
import type { MarkExpensesPaidInput } from './types.ts'
import type { PaymentRecordUpdateInput } from './types.ts'
import { appointmentInput, appointmentReplyInput, clientTodoDoneInput, crewPayAckInput, todoAckInput } from './inputs.ts'
import { crewLaborDayInput, crewLaborReportInput } from './inputs.ts'
import type { Appointment, AppointmentInput, AppointmentReplyInput, CaseAppointments, ClientTodoDoneInput, CrewPayAckInput, DayReminders, TodoAckInput } from './types.ts'
import type { CrewLaborDayInput, CrewLaborReportInput } from './types.ts'
import type { Measurement, MeasurementInput } from './types.ts'
import { clientItemInput, clientItemsAskInput, clientItemSizeInput, clientItemSizeReplyInput, clientItemSizesUsedInput, clientItemStatusInput } from './inputs.ts'
import type { CaseClientItems, ClientItem, ClientItemInput, ClientItemSizeInput, ClientItemSizeReplyInput, ClientItemSizesUsedInput, ClientItemStatus } from './types.ts'
import { materialOrderInput } from './inputs.ts'
import { selectionCrewSuppliedInput, selectionDecideByInput, selectionLeadDaysInput, selectionOrdersInput } from './inputs.ts'
import type { SelectionLeadDaysInput, SelectionOrders, SelectionOrdersInput } from './types.ts'
import type { ScheduleSite } from './types.ts'
import type { CaseMaterialOrders, MaterialOrder, MaterialOrderInput, OpenMaterialOrders } from './types.ts'
import { beforeAfterOrderInput, beforeAfterPairInput } from './inputs.ts'
import { clientFeedbackInput } from './inputs.ts'
import { handoverItemInput } from './inputs.ts'
import type { CaseHandover, HandoverItem, HandoverItemInput } from './types.ts'
import type { CaseFeedback, ClientFeedbackInput, StudioFeedback, WarrantyCheckin } from './types.ts'
import type { BeforeAfterPair, BeforeAfterPairInput, CaseBeforeAfter } from './types.ts'
import { measurementInput, measurementOpeningInput } from './inputs.ts'
import { extraRevisionInput, validUntilInput } from './inputs.ts'
import type { Material, MaterialInput, SavedMaterial } from './types.ts'
import { materialInput } from './inputs.ts'
import type { DeletedCatalogResult, StarterCatalogResult } from './types.ts'
import type { CatalogPriceAdjustInput, CatalogPriceAdjustResult } from './types.ts'
import { catalogPriceAdjustInput } from './inputs.ts'
import type { SelectionAnswers, SelectionsReminder, SelectionTakeBack, SelectionTakeBackInput } from './types.ts'
import { selectionChangeOrderInput, selectionPriceSettledInput, selectionReplyInput, selectionTakeBackInput } from './inputs.ts'
import { catalogInput, crewAliasInput, crewAssignmentInput, crewContactInput, crewDoneInput, crewRescheduleInput, designAgreementInput, expenseInput, meetingInput, newSelectionInput, proposalInput, proposalReplyInput, proposalSelectionsInput, punchItemInput, repairInput, retentionInput, selectionInput, selectionTradeInput, siteLogPhraseInput, todoInput, warrantyItemInput } from './inputs.ts'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly studio: Studio | undefined

  constructor(status: number, code: string, message: string, studio?: Studio) {
    super(message)
    this.status = status
    this.code = code
    this.studio = studio
  }

  get retryable(): boolean {
    return isRetryableStatus(this.status)
  }
}

export function isRetryableError(error: unknown): boolean {
  return !(error instanceof ApiError) || error.retryable
}

async function fetchApi(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`/api${path}`, init)
  } catch {
    throw new ApiError(0, 'network', networkErrorMessage)
  }
}

type SharedGet = { promise: Promise<unknown>; keepUntil: number | null; prefetched: boolean }

const prefetchKeepMs = 5000
const sharedGets = new Map<string, SharedGet>()
let prefetching = false

export function prefetch(start: () => void) {
  prefetching = true
  try {
    start()
  } finally {
    prefetching = false
  }
}

export function forgetSharedRequests() {
  sharedGets.clear()
}

function reusableGet(path: string): SharedGet | undefined {
  const shared = sharedGets.get(path)
  if (shared && (shared.keepUntil === null || Date.now() < shared.keepUntil)) {
    return shared
  }
  return undefined
}

function sharedGet<T>(path: string): Promise<T> {
  const reusable = reusableGet(path)
  if (reusable) {
    reusable.prefetched ||= prefetching
    return reusable.promise as Promise<T>
  }
  const promise = send<T>('GET', path)
  const shared: SharedGet = { promise, keepUntil: null, prefetched: prefetching }
  sharedGets.set(path, shared)
  promise.then(
    () => {
      if (sharedGets.get(path) !== shared) {
        return
      }
      if (shared.prefetched) {
        shared.keepUntil = Date.now() + prefetchKeepMs
      } else {
        sharedGets.delete(path)
      }
    },
    () => {
      if (sharedGets.get(path) === shared) {
        sharedGets.delete(path)
      }
    },
  )
  return promise
}

export function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (method === 'GET') {
    return sharedGet<T>(path)
  }
  sharedGets.clear()
  return send<T>(method, path, body).finally(() => sharedGets.clear())
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', keepalive: path.endsWith('/sent') }
  if (body instanceof FormData) {
    init.body = body
  } else if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }
  const response = await fetchApi(path, init)
  if (response.status === 204) {
    return undefined as T
  }
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const failure = (data ?? {}) as { error?: string; message?: string; studio?: Studio }
    const fallback = response.status >= 500 ? networkErrorMessage : '連線失敗，請稍後再試'
    throw new ApiError(response.status, failure.error ?? 'unknown', failure.message ?? fallback, failure.studio)
  }
  return data as T
}

function remembered(auth: { authenticated: boolean }): { authenticated: boolean } {
  rememberSignedIn(auth.authenticated)
  return auth
}

function signOut(path: string): Promise<{ authenticated: boolean }> {
  rememberSignedIn(false)
  return request<{ authenticated: boolean }>('POST', path)
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message
  }
  return networkErrorMessage
}

export const api = {
  health: () => request<{ status: string; siteLabel?: string }>('GET', '/health'),
  me: () => request<{ authenticated: boolean }>('GET', '/auth/me').then(remembered),
  login: (password: string) => request<{ authenticated: boolean }>('POST', '/auth/login', { password }).then(remembered),
  logout: () => signOut('/auth/logout'),
  logoutAll: () => signOut('/auth/logout-all'),

  holidayCoverage: () => request<{ throughYear: number }>('GET', '/holiday-coverage'),
  listActivity: () => request<Activity[]>('GET', '/activity'),
  receivables: () => request<ReceivablesOverview>('GET', '/receivables'),
  uninvoicedPayments: (month: string) =>
    request<UninvoicedPayment[]>('GET', month ? `/uninvoiced-payments?month=${encodeURIComponent(month)}` : '/uninvoiced-payments'),
  search: (query: string) => request<SearchResults>('GET', `/search?q=${encodeURIComponent(query)}`),
  monthlyReport: (month: string) => request<MonthlyReport>('GET', `/reports/monthly?month=${encodeURIComponent(month)}`),
  annualSummary: (year: string) => request<AnnualSummary>('GET', `/reports/annual?year=${encodeURIComponent(year)}`),
  payeeAnnual: (year: string) => request<PayeeAnnual>('GET', `/reports/payees?year=${encodeURIComponent(year)}`),
  yearEndCheck: (year: string) => request<YearEndCheck>('GET', `/reports/year-end?year=${encodeURIComponent(year)}`),
  taxPeriodReport: (period: string) => request<TaxPeriodReport>('GET', `/reports/tax-period?period=${encodeURIComponent(period)}`),
  cashFlow: (days: number) => request<CashFlow>('GET', `/cash-flow?days=${days}`),
  backupStatus: () => request<BackupStatus>('GET', '/backup-status'),
  getStudio: () => request<Studio>('GET', '/studio'),
  saveStudio: (studio: Studio) => request<Studio>('PUT', '/studio', studio),
  getCalendarFeed: () => request<CalendarFeed>('GET', '/calendar-feed'),
  rotateCalendarFeed: () => request<CalendarFeed>('POST', '/calendar-feed'),
  disableCalendarFeed: () => request<void>('DELETE', '/calendar-feed'),
  listCases: (archived = false) => request<Case[]>('GET', archived ? '/cases?archived=true' : '/cases'),
  getCase: (id: number) => request<Case>('GET', `/cases/${id}`),
  createCase: (input: CaseInput) => request<Case>('POST', '/cases', caseInput(input)),
  updateCase: (id: number, input: CaseInput, finishChangeReason = '') =>
    request<Case>('PUT', `/cases/${id}`, { ...caseInput(input), finishChangeReason }),
  setCaseInvoiceInfo: (id: number, input: InvoiceInfoInput) => request<Case>('PUT', `/cases/${id}/invoice-info`, invoiceInfoInput(input)),
  submitInvoiceInfo: (token: string, input: InvoiceInfoInput) =>
    request<ShareView>('PUT', `/share/${encodeURIComponent(token)}/invoice-info`, invoiceInfoInput(input)),
  listFinishChanges: (caseId: number) => request<FinishChange[]>('GET', `/cases/${caseId}/finish-changes`),
  setConstructionFinished: (id: number, finished: boolean) => request<Case>('PUT', `/cases/${id}/construction-finished`, constructionFinishedInput({ finished })),
  setNoVisitNeeded: (id: number, trade: string) => request<Case>('POST', `/cases/${id}/no-visit-needed`, noVisitNeededInput({ trade })),
  setDesignStageSkipped: (id: number, step: DesignStageStepKey, skipped: boolean) =>
    request<Case>('PUT', `/cases/${id}/design-stage/skipped`, designStageSkipInput({ step, skipped })),
  coverChoices: (id: number) => request<CaseCoverChoices>('GET', `/cases/${id}/cover`),
  setCover: (id: number, photoId: number | null) => request<Case>('PUT', `/cases/${id}/cover`, caseCoverInput({ photoId })),
  designOverview: (id: number) => request<DesignOverview>('GET', `/cases/${id}/design-overview`),
  archiveCase: (id: number) => request<Case>('POST', `/cases/${id}/archive`),
  unarchiveCase: (id: number) => request<Case>('POST', `/cases/${id}/unarchive`),
  deleteCase: (id: number) => request<void>('DELETE', `/cases/${id}`),

  wholeCatalog: () => request<CatalogItem[]>('GET', '/catalog?all=true'),
  listCatalog: (query: string) => request<CatalogItem[]>('GET', `/catalog?q=${encodeURIComponent(query)}`),
  createCatalogItem: (input: CatalogInput) => request<CatalogItem>('POST', '/catalog', catalogInput(input)),
  updateCatalogItem: (id: number, input: CatalogInput) => request<CatalogItem>('PUT', `/catalog/${id}`, catalogInput(input)),
  deleteCatalogItem: (id: number) => request<void>('DELETE', `/catalog/${id}`),
  addStarterCatalog: () => request<StarterCatalogResult>('POST', '/catalog/starter'),
  deleteUnpricedCatalog: () => request<DeletedCatalogResult>('DELETE', '/catalog/unpriced'),
  previewCatalogPriceAdjust: (input: CatalogPriceAdjustInput) => request<CatalogPriceAdjustResult>('POST', '/catalog/price-adjust/preview', catalogPriceAdjustInput(input)),
  adjustCatalogPrices: (input: CatalogPriceAdjustInput) => request<CatalogPriceAdjustResult>('POST', '/catalog/price-adjust', catalogPriceAdjustInput(input)),
  listQuoteBundles: () => request<QuoteBundle[]>('GET', '/quote-bundles'),
  createQuoteBundle: (input: QuoteBundleInput) => request<QuoteBundle>('POST', '/quote-bundles', quoteBundleInput(input)),
  renameQuoteBundle: (id: number, name: string) => request<QuoteBundle>('PUT', `/quote-bundles/${id}`, quoteBundleNameInput({ name })),
  deleteQuoteBundle: (id: number) => request<void>('DELETE', `/quote-bundles/${id}`),
  quoteBundleItems: (id: number) => request<QuoteBundleItems>('GET', `/quote-bundles/${id}/items`),

  listQuotes: (caseId: number) => request<Quote[]>('GET', `/cases/${caseId}/quotes`),
  createQuote: (caseId: number, copy?: CreateQuoteInput) =>
    request<Quote>('POST', `/cases/${caseId}/quotes`, copy ? createQuoteInput(copy) : undefined),
  listQuoteSources: (caseId: number) => request<QuoteSource[]>('GET', `/cases/${caseId}/quote-sources`),
  getQuote: (id: number) => request<Quote>('GET', `/quotes/${id}`),
  updateQuote: (id: number, items: LineItem[], terms: string, discount: number, taxRate: number, applyDesignCredit: boolean) =>
    request<Quote>('PUT', `/quotes/${id}`, { items, terms, discount, taxRate, applyDesignCredit }),
  sendQuote: (id: number) => request<Quote>('POST', `/quotes/${id}/send`),
  withdrawQuote: (id: number) => request<Quote>('POST', `/quotes/${id}/withdraw`),
  reviseQuote: (id: number) => request<Quote>('POST', `/quotes/${id}/next-version`),
  dropQuoteRevision: (id: number) => request<Quote>('DELETE', `/quotes/${id}`),
  setQuoteValidUntil: (id: number, validUntil: string) =>
    request<Quote>('PUT', `/quotes/${id}/valid-until`, validUntilInput({ validUntil })),
  recordQuoteReminder: (id: number) => request<Quote>('POST', `/quotes/${id}/reminded`),
  dismissQuoteAreaCheck: (id: number) => request<Quote>('DELETE', `/quotes/${id}/area-check`),
  quoteUsualItems: (id: number) => request<QuoteUsualItems>('GET', `/quotes/${id}/usual-items`),
  markQuoteItemsUnneeded: (id: number, input: UnneededItemsInput) =>
    request<Pick<QuoteUsualItems, 'unneeded'>>('POST', `/quotes/${id}/unneeded-items`, unneededItemsInput(input)),

  listChangeOrders: (caseId: number) => request<ChangeOrder[]>('GET', `/cases/${caseId}/change-orders`),
  createChangeOrder: (caseId: number, input: ChangeOrderInput) =>
    request<ChangeOrder>('POST', `/cases/${caseId}/change-orders`, input),
  getChangeOrder: (id: number) => request<ChangeOrder>('GET', `/change-orders/${id}`),
  previewChangeOrderBilling: (caseId: number, amount: number, title: string, changeOrderId: number | null) =>
    request<{ billing: ChangeOrderBilling | null }>(
      'GET',
      `/cases/${caseId}/change-order-billing-preview?${new URLSearchParams({ amount: String(amount), title, ...(changeOrderId === null ? {} : { changeOrderId: String(changeOrderId) }) })}`,
    ),
  updateChangeOrder: (id: number, input: ChangeOrderInput) => request<ChangeOrder>('PUT', `/change-orders/${id}`, input),
  sendChangeOrder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/send`),
  deleteChangeOrder: (id: number) => request<void>('DELETE', `/change-orders/${id}`),
  parkChangeOrder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/park`),
  withdrawChangeOrder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/withdraw`),
  recordChangeOrderReminder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/reminded`),

  listPayments: (caseId: number) => request<Payments>('GET', `/cases/${caseId}/payments`),
  setPaymentOutlook: (caseId: number, hidden: boolean) => request<Payments>('PUT', `/cases/${caseId}/payment-outlook`, paymentOutlookInput({ hidden })),
  addDesignFee: (caseId: number, input: MilestoneInput) =>
    request<PaymentMilestone>('POST', `/cases/${caseId}/design-fees`, { name: input.name, amount: input.amount }),
  addExtraRevision: (caseId: number, number: number) =>
    request<PaymentMilestone>('POST', `/cases/${caseId}/design-fees/extra-revision`, extraRevisionInput({ number })),
  deleteDesignFee: (id: number) => request<void>('DELETE', `/payments/${id}`),
  billAdvances: (caseId: number, input: AdvanceBillInput) => request<PaymentMilestone>('POST', `/cases/${caseId}/advances`, advanceBillInput(input)),
  deleteAdvance: (id: number) => request<void>('DELETE', `/payments/${id}`),
  replacePayments: (caseId: number, milestones: MilestoneInput[]) =>
    request<Payments>('PUT', `/cases/${caseId}/payments`, { milestones: milestones.map(milestoneInput) }),
  listCareGuides: () => request<CareGuide[]>('GET', '/care-guides'),
  replaceCareGuides: (guides: CareGuideInput[]) => request<CareGuide[]>('PUT', '/care-guides', { guides: guides.map(careGuideInput) }),
  resetCareGuides: () => request<CareGuide[]>('DELETE', '/care-guides'),
  listWorkStandards: () => request<WorkStandardList[]>('GET', '/work-standards'),
  replaceWorkStandards: (lists: WorkStandardListInput[]) => request<WorkStandardList[]>('PUT', '/work-standards', { lists: lists.map(workStandardListInput) }),
  resetWorkStandards: () => request<WorkStandardList[]>('DELETE', '/work-standards'),
  listPhotoLists: () => request<PhotoList[]>('GET', '/photo-lists'),
  replacePhotoLists: (lists: PhotoListInput[]) => request<PhotoList[]>('PUT', '/photo-lists', { lists: lists.map(photoListInput) }),
  resetPhotoLists: () => request<PhotoList[]>('DELETE', '/photo-lists'),
  concealedPhotos: (caseId: number) => request<ConcealedPhotoGroup[]>('GET', `/cases/${caseId}/concealed-photos`),
  addPhotoItemPhotos: (itemId: number, photoIds: number[]) => request<CrewPhotoItem>('POST', `/photo-items/${itemId}/photos`, crewPhotoItemPhotosInput({ photoIds })),
  removePhotoItemPhoto: (itemId: number, photoId: number) => request<CrewPhotoItem>('DELETE', `/photo-items/${itemId}/photos/${photoId}`),
  askCrewForPhotosAgain: (assignmentId: number) => request<CrewAssignment>('POST', `/schedule/${assignmentId}/photos-needed`),
  setPhotoItemWaived: (itemId: number, waived: boolean) => request<CrewPhotoItem>('PUT', `/photo-items/${itemId}/waived`, crewPhotoItemWaivedInput({ waived })),
  listTodoTemplates: () => request<TodoTemplate[]>('GET', '/todo-templates'),
  replaceTodoTemplates: (templates: TodoTemplateInput[]) => request<TodoTemplate[]>('PUT', '/todo-templates', { templates: templates.map((template) => todoTemplateInput({ ...template, items: template.items.map(todoTemplateItemInput) })) }),
  resetTodoTemplates: () => request<TodoTemplate[]>('DELETE', '/todo-templates'),
  listStopNotices: () => request<StopNotice[]>('GET', '/stop-notices'),
  createStopNotice: (input: StopNoticeInput) => request<StopNotice>('POST', '/stop-notices', stopNoticeInput(input)),
  updateStopNotice: (id: number, input: StopNoticeInput) => request<StopNotice>('PUT', `/stop-notices/${id}`, stopNoticeInput(input)),
  deleteStopNotice: (id: number) => request<void>('DELETE', `/stop-notices/${id}`),
  recordStopNoticeSent: (id: number, input: StopNoticeSentInput) => request<StopNotice>('POST', `/stop-notices/${id}/sent`, stopNoticeSentInput(input)),
  listWarrantyItems: (caseId: number) => request<WarrantyItem[]>('GET', `/cases/${caseId}/warranty-items`),
  replaceWarrantyItems: (caseId: number, items: WarrantyItemInput[]) =>
    request<WarrantyItem[]>('PUT', `/cases/${caseId}/warranty-items`, { items: items.map(warrantyItemInput) }),
  listMeasurements: (caseId: number) => request<Measurement[]>('GET', `/cases/${caseId}/measurements`),
  replaceMeasurements: (caseId: number, items: MeasurementInput[]) =>
    request<Measurement[]>('PUT', `/cases/${caseId}/measurements`, { items: items.map((item) => measurementInput({ ...item, openings: item.openings?.map(measurementOpeningInput) })) }),
  requestPayment: (id: number, dueOn = '') => request<PaymentMilestone>('POST', `/payments/${id}/request`, paymentDueInput({ dueOn })),
  setPaymentDue: (id: number, dueOn: string) => request<PaymentMilestone>('PUT', `/payments/${id}/due-on`, paymentDueInput({ dueOn })),
  withdrawPaymentRequest: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/withdraw`),
  recordPaymentReminder: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/reminded`),
  markPaid: (id: number, input: PaymentInput) => request<PaymentMilestone>('POST', `/payments/${id}/paid`, paymentInput(input)),
  waiveShortfall: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/waive-shortfall`),
  recordTransferReport: (id: number, input: PaymentInput) =>
    request<PaymentMilestone>('POST', `/transfer-reports/${id}/record`, paymentInput(input)),
  dismissTransferReport: (id: number, reason: string) =>
    request<PaymentMilestone>('POST', `/transfer-reports/${id}/dismiss`, transferReportDismissInput({ reason })),
  recordTransferBatch: (batchId: number, input: TransferBatchInput) => request<TransferBatchResult>('POST', `/transfer-batches/${batchId}/record`, transferBatchInput(input)),
  dismissTransferBatch: (batchId: number, reason: string) => request<TransferBatchDismissal>('POST', `/transfer-batches/${batchId}/dismiss`, transferReportDismissInput({ reason })),
  matchBankStatement: (text: string) => request<BankStatementMatch>('POST', '/bank-statements/match', bankStatementInput({ text })),
  matchExpenseStatement: (text: string) => request<ExpenseStatementMatch>('POST', '/bank-statements/match-expenses', bankStatementInput({ text })),
  setReceiptNo: (id: number, receiptNo: string) => request<PaymentMilestone>('PUT', `/payments/${id}/receipt-no`, { receiptNo }),
  updatePaymentRecord: (id: number, input: PaymentRecordUpdateInput) =>
    request<PaymentMilestone>('PUT', `/payment-records/${id}`, paymentRecordUpdateInput(input)),
  deletePaymentRecord: (id: number, reason: string) =>
    request<PaymentMilestone>('POST', `/payment-records/${id}/delete`, paymentRecordDeleteInput({ reason })),
  receiptLink: (id: number) => request<PaymentMilestone>('POST', `/payments/${id}/receipt-link`),
  setRetention: (id: number, retentionMonths: number) =>
    request<PaymentMilestone>('PUT', `/payments/${id}/retention`, retentionInput({ retentionMonths })),
  setMilestoneTrigger: (id: number, input: MilestoneTriggerInput) =>
    request<PaymentMilestone>('PUT', `/payments/${id}/trigger`, milestoneTriggerInput(input)),

  listSiteLogs: (caseId: number) => request<SiteLog[]>('GET', `/cases/${caseId}/site-logs`),
  createSiteLog: (caseId: number, input: SiteLogInput) => request<SiteLog>('POST', `/cases/${caseId}/site-logs`, input),
  updateSiteLog: (id: number, input: SiteLogInput) => request<SiteLog>('PUT', `/site-logs/${id}`, input),
  deleteSiteLog: (id: number) => request<void>('DELETE', `/site-logs/${id}`),
  listStopDays: (caseId: number) => request<StopDays>('GET', `/cases/${caseId}/stop-days`),
  listSiteLogPhrases: () => request<SiteLogPhrase[]>('GET', '/site-log-phrases'),
  createSiteLogPhrase: (input: SiteLogPhraseInput) => request<SiteLogPhrase>('POST', '/site-log-phrases', siteLogPhraseInput(input)),
  deleteSiteLogPhrase: (id: number) => request<void>('DELETE', `/site-log-phrases/${id}`),
  listRepairs: (caseId: number) => request<RepairRequest[]>('GET', `/cases/${caseId}/repairs`),
  setRepairHandled: (id: number, handled: boolean) => request<RepairRequest>('POST', `/repairs/${id}/${handled ? 'handled' : 'reopen'}`),
  listClientRequests: (caseId: number) => request<ClientRequest[]>('GET', `/cases/${caseId}/client-requests`),
  convertClientRequest: (id: number) => request<ClientRequest>('POST', `/client-requests/${id}/convert`),
  declineClientRequest: (id: number, reply: string) =>
    request<ClientRequest>('POST', `/client-requests/${id}/decline`, clientRequestReplyInput({ reply })),
  reopenClientRequest: (id: number) => request<ClientRequest>('POST', `/client-requests/${id}/reopen`),
  listCrewRequests: (caseId: number) => request<CrewRequest[]>('GET', `/cases/${caseId}/crew-requests`),
  handleCrewRequest: (id: number, reply: string) =>
    request<CrewRequest>('POST', `/crew-requests/${id}/handle`, crewRequestHandleInput({ reply })),
  reopenCrewRequest: (id: number) => request<CrewRequest>('POST', `/crew-requests/${id}/reopen`),
  recordCrewRequestLineSent: (id: number) => request<CrewRequest>('POST', `/crew-requests/${id}/line-sent`),
  listCrewIssues: (caseId: number) => request<CrewIssue[]>('GET', `/cases/${caseId}/crew-issues`),
  replyCrewIssue: (id: number, reply: string) => request<CrewIssue>('POST', `/crew-issues/${id}/reply`, crewIssueReplyInput({ reply })),
  convertCrewIssueToTodo: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/todo`),
  convertCrewIssueToChangeOrder: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/change-order`),
  dismissCrewIssue: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/dismiss`),
  dismissCrewIssueResult: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/dismiss-result`),
  recordCrewIssueLineSent: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/line-sent`),
  listCrewClaims: (caseId: number) => request<CrewClaim[]>('GET', `/cases/${caseId}/crew-claims`),
  recordCrewClaim: (id: number, input: CrewClaimRecordInput) => request<CrewClaim>('POST', `/crew-claims/${id}/record`, crewClaimRecordInput(input)),
  recordCrewContactClaims: (contactId: number, input: CrewClaimBatchRecordInput) =>
    request<CrewClaim[]>('POST', `/crew-contacts/${contactId}/claims/record`, crewClaimBatchRecordInput(input)),
  returnCrewClaim: (id: number, reason: string) => request<CrewClaim>('POST', `/crew-claims/${id}/return`, crewClaimReturnInput({ reason })),
  uploadPhoto: (caseId: number, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<Photo>('POST', `/cases/${caseId}/photos`, form)
  },
  importLine: (caseId: number, chatName: string, text: string) =>
    request<LineImportResult>('POST', `/cases/${caseId}/line-imports`, { chatName, text }),
  listLineDays: (caseId: number) => request<LineDay[]>('GET', `/cases/${caseId}/line-days`),
  listLineMessages: (caseId: number, date: string) =>
    request<LineMessage[]>('GET', `/cases/${caseId}/line-days/${date}/messages`),
  generateDigest: (caseId: number, date: string) => request<LineDigest>('POST', `/cases/${caseId}/line-days/${date}/digest`),
  saveDigestAsSiteLog: (digestId: number, input: SiteLogInput) =>
    request<SiteLog>('POST', `/line-digests/${digestId}/site-log`, input),
  listPunchItems: (caseId: number) => request<PunchItem[]>('GET', `/cases/${caseId}/punch-items`),
  createPunchItem: (caseId: number, input: PunchItemInput) =>
    request<PunchItem>('POST', `/cases/${caseId}/punch-items`, punchItemInput(input)),
  updatePunchItem: (id: number, input: PunchItemInput) => request<PunchItem>('PUT', `/punch-items/${id}`, punchItemInput(input)),
  setPunchItemFixed: (id: number, fixed: boolean) =>
    request<PunchItem>('POST', `/punch-items/${id}/${fixed ? 'fixed' : 'reopen'}`),
  deletePunchItem: (id: number) => request<void>('DELETE', `/punch-items/${id}`),
  acceptanceLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/acceptance-link`),
  recordAcceptanceReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/acceptance-reminded`),
  dispatchPunchTrade: (caseId: number, trade: string) =>
    request<PunchDispatch>('POST', `/cases/${caseId}/punch-dispatch`, punchDispatchInput({ trade })),
  listMeetings: (caseId: number) => request<MeetingNote[]>('GET', `/cases/${caseId}/meetings`),
  createMeeting: (caseId: number, input: MeetingInput) => request<MeetingNote>('POST', `/cases/${caseId}/meetings`, meetingInput(input)),
  updateMeeting: (id: number, input: MeetingInput) => request<MeetingNote>('PUT', `/meetings/${id}`, meetingInput(input)),
  deleteMeeting: (id: number) => request<void>('DELETE', `/meetings/${id}`),
  sendMeeting: (id: number) => request<MeetingNote>('POST', `/meetings/${id}/send`),
  recordMeetingReminder: (id: number) => request<MeetingNote>('POST', `/meetings/${id}/reminded`),
  listProposals: (caseId: number) => request<Proposal[]>('GET', `/cases/${caseId}/proposals`),
  createProposal: (caseId: number, input: ProposalInput) => request<Proposal>('POST', `/cases/${caseId}/proposals`, proposalInput(input)),
  getProposal: (id: number) => request<Proposal>('GET', `/proposals/${id}`),
  updateProposal: (id: number, input: ProposalInput) => request<Proposal>('PUT', `/proposals/${id}`, proposalInput(input)),
  deleteProposal: (id: number) => request<void>('DELETE', `/proposals/${id}`),
  sendProposal: (id: number) => request<Proposal>('POST', `/proposals/${id}/send`),
  reviseProposal: (id: number) => request<Proposal>('POST', `/proposals/${id}/revise`),
  listProposalSelections: (id: number) => request<ProposalSelection[]>('GET', `/proposals/${id}/selections`),
  createProposalSelections: (id: number, input: ProposalSelectionsInput) => request<ProposalSelection[]>('POST', `/proposals/${id}/selections`, proposalSelectionsInput(input)),
  recordProposalReminder: (id: number) => request<Proposal>('POST', `/proposals/${id}/reminded`),
  listDesignAgreements: (caseId: number) => request<DesignAgreement[]>('GET', `/cases/${caseId}/design-agreements`),
  startDesignAgreement: (caseId: number) => request<DesignAgreement>('POST', `/cases/${caseId}/design-agreements`),
  getDesignAgreement: (id: number) => request<DesignAgreement>('GET', `/design-agreements/${id}`),
  updateDesignAgreement: (id: number, input: DesignAgreementInput) =>
    request<DesignAgreement>('PUT', `/design-agreements/${id}`, designAgreementInput(input)),
  deleteDesignAgreement: (id: number) => request<void>('DELETE', `/design-agreements/${id}`),
  sendDesignAgreement: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/send`),
  withdrawDesignAgreement: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/withdraw`),
  stopDesignAgreement: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/stop`),
  setDesignAgreementValidUntil: (id: number, validUntil: string) =>
    request<DesignAgreement>('PUT', `/design-agreements/${id}/valid-until`, validUntilInput({ validUntil })),
  recordDesignAgreementReminder: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/reminded`),
  replyProposal: (token: string, input: ProposalReplyInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/proposal-reply`, proposalReplyInput(input)),
  listLinkOpens: (caseId: number) => request<LinkOpen[]>('GET', `/cases/${caseId}/link-opens`),
  listDocuments: (caseId: number) => request<CaseDocument[]>('GET', `/cases/${caseId}/documents`),
  uploadDocument: (caseId: number, file: File, input: DocumentUpload) => {
    const form = new FormData()
    form.append('file', file)
    form.append('title', input.title)
    form.append('category', input.category)
    form.append('note', input.note)
    form.append('clientVisible', String(input.clientVisible))
    if (input.groupId) {
      form.append('groupId', String(input.groupId))
    }
    input.trades?.forEach((trade) => form.append('trades', trade))
    input.revisionTrades?.forEach((trade) => form.append('revisionTrades', trade))
    if (input.affectsCrews !== undefined) {
      form.append('affectsCrews', String(input.affectsCrews))
    }
    return request<CaseDocument>('POST', `/cases/${caseId}/documents`, form)
  },
  setDocumentTrades: (id: number, input: DocumentTradesInput) => request<CaseDocument>('PUT', `/documents/${id}/trades`, documentTradesInput(input)),
  listDrawingViews: (caseId: number) => request<CaseDrawingViews>('GET', `/cases/${caseId}/drawing-views`),
  deleteDocument: (id: number) => request<void>('DELETE', `/documents/${id}`),
  listDrawingReviews: (caseId: number) => request<CaseDrawingReviews>('GET', `/cases/${caseId}/drawing-reviews`),
  reviewDrawing: (id: number, input: DrawingReviewInput) => request<DrawingReview>('POST', `/documents/${id}/review`, drawingReviewInput(input)),
  addDrawingReviewTodos: (id: number, input: DrawingReviewTodosInput) => request<DrawingReview>('POST', `/documents/${id}/review/todos`, drawingReviewTodosInput(input)),
  documentLink: (id: number) => request<{ token: string }>('POST', `/documents/${id}/link`),
  requestDocumentApproval: (id: number) => request<{ token: string }>('POST', `/documents/${id}/approval`),
  recordDocumentApprovalReminder: (id: number) => request<CaseDocument>('POST', `/documents/${id}/approval/reminded`),
  crewAssignmentLink: (id: number) => request<{ token: string; work: { hasConfirmedQuote: boolean; items: CrewMessageItem[] }; selections?: CrewSelectionCount; drawings?: string[]; coverHolds?: CoverHold[] }>('POST', `/schedule/${id}/link`),
  listExpenses: (caseId: number) => request<Expense[]>('GET', `/cases/${caseId}/expenses`),
  getCaseProfit: (caseId: number) => request<CaseProfit | null>('GET', `/cases/${caseId}/profit`),
  seeCaseProfit: (caseId: number) => request<CaseProfit | null>('POST', `/cases/${caseId}/profit/seen`),
  createExpense: (caseId: number, input: ExpenseInput) => request<Expense>('POST', `/cases/${caseId}/expenses`, expenseInput(input)),
  updateExpense: (id: number, input: ExpenseInput) => request<Expense>('PUT', `/expenses/${id}`, expenseInput(input)),
  deleteExpense: (id: number) => request<void>('DELETE', `/expenses/${id}`),
  listDuePayables: () => request<Payable[]>('GET', '/payables/due'),
  listOpenOverpayments: () => request<OpenOverpayments>('GET', '/overpayments'),
  markExpensesPaid: (input: MarkExpensesPaidInput) => request<{ updated: number }>('POST', '/expenses/paid', markExpensesPaidInput(input)),
  listDeposits: (caseId: number) => request<Deposit[]>('GET', `/cases/${caseId}/deposits`),
  createDeposit: (caseId: number, input: DepositInput) => request<Deposit>('POST', `/cases/${caseId}/deposits`, depositInput(input)),
  updateDeposit: (id: number, input: DepositInput) => request<Deposit>('PUT', `/deposits/${id}`, depositInput(input)),
  deleteDeposit: (id: number) => request<void>('DELETE', `/deposits/${id}`),
  refundDeposit: (id: number, input: DepositRefundInput) => request<Deposit>('POST', `/deposits/${id}/refund`, depositRefundInput(input)),
  undoDepositRefund: (id: number) => request<Deposit>('DELETE', `/deposits/${id}/refund`),
  createDepositExpense: (id: number, input: ExpenseInput) => request<Deposit>('POST', `/deposits/${id}/expense`, expenseInput(input)),
  listSelections: (caseId: number) => request<Selection[]>('GET', `/cases/${caseId}/selections`),
  listSelectionTakeBacks: (caseId: number) => request<SelectionTakeBack[]>('GET', `/cases/${caseId}/selection-take-backs`),
  createSelection: (caseId: number, input: NewSelectionInput) => request<Selection>('POST', `/cases/${caseId}/selections`, newSelectionInput(input)),
  previewSelectionDecision: (caseId: number, planned: Pick<SelectionInput, 'location' | 'item' | 'spec' | 'trade'>, leadDays?: number) =>
    request<SelectionDecision>('GET', `/cases/${caseId}/selection-decision?${new URLSearchParams({ location: planned.location, item: planned.item, spec: planned.spec, trade: planned.trade, leadDays: String(leadDays ?? '') })}`),
  updateSelection: (id: number, input: SelectionInput) => request<Selection>('PUT', `/selections/${id}`, selectionInput(input)),
  setSelectionTrade: (id: number, input: SelectionTradeInput) => request<Selection>('PUT', `/selections/${id}/trade`, selectionTradeInput(input)),
  deleteSelection: (id: number) => request<void>('DELETE', `/selections/${id}`),
  selectionChangeOrder: (caseId: number, selectionIds: number[]) =>
    request<ChangeOrder>('POST', `/cases/${caseId}/selection-change-order`, selectionChangeOrderInput({ selectionIds })),
  settleSelectionPrices: (caseId: number, selectionIds: number[], settled: boolean) =>
    request<Selection[]>('PUT', `/cases/${caseId}/selection-price-settled`, selectionPriceSettledInput({ selectionIds, settled })),
  listSelectionOrders: (caseId: number) => request<SelectionOrders>('GET', `/cases/${caseId}/selection-orders`),
  createSelectionOrders: (caseId: number, input: SelectionOrdersInput) => request<{ orders: MaterialOrder[] }>('POST', `/cases/${caseId}/selection-orders`, selectionOrdersInput(input)),
  setSelectionsCrewSupplied: (caseId: number, selectionIds: number[], supplied: boolean) =>
    request<void>('PUT', `/cases/${caseId}/selection-crew-supplied`, selectionCrewSuppliedInput({ selectionIds, supplied })),
  setSelectionLeadDays: (id: number, input: SelectionLeadDaysInput) => request<Material>('PUT', `/selections/${id}/lead-days`, selectionLeadDaysInput(input)),
  setSelectionDecideBy: (id: number, decideBy: string | null, leadDays?: number) => request<void>('PUT', `/selections/${id}/decide-by`, selectionDecideByInput({ decideBy, leadDays })),
  selectionsLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/selections-link`),
  recordSelectionsReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/selections-reminded`),
  listSchedule: (from: string, to: string) =>
    request<ScheduledCrew[]>('GET', `/schedule?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  listScheduleSites: (from: string, to: string) =>
    request<ScheduleSite[]>('GET', `/schedule/sites?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  listCrews: () => request<Crew[]>('GET', '/crews'),
  crewLastPay: (caseId: number, crewName: string, trade: string) =>
    request<{ last: CrewLastPay | null }>('GET', `/cases/${caseId}/crew-last-pay?${new URLSearchParams({ crewName, trade })}`),
  listCrewContacts: () => request<CrewContact[]>('GET', '/crew-contacts'),
  getCrewContact: (id: number) => request<CrewContactDetail>('GET', `/crew-contacts/${id}`),
  setCrewInsurance: (id: number, input: CrewInsuranceInput) => request<CrewContact>('PUT', `/crew-contacts/${id}/insurance`, crewInsuranceInput(input)),
  createCrewContact: (input: CrewContactInput) => request<CrewContact>('POST', '/crew-contacts', crewContactInput(input)),
  updateCrewContact: (id: number, input: CrewContactInput) => request<CrewContact>('PUT', `/crew-contacts/${id}`, crewContactInput(input)),
  deleteCrewContact: (id: number) => request<void>('DELETE', `/crew-contacts/${id}`),
  importCrewContacts: () => request<CrewImportResult>('POST', '/crew-contacts/import'),
  addCrewAlias: (id: number, alias: string) => request<CrewContact>('POST', `/crew-contacts/${id}/aliases`, crewAliasInput({ alias })),
  listCrewNameDismissals: () => request<string[]>('GET', '/crew-name-dismissals'),
  dismissCrewName: (name: string) => request<void>('POST', '/crew-name-dismissals', crewNameDismissalInput({ name })),
  listTaskSnoozes: () => request<TaskSnooze[]>('GET', '/task-snoozes'),
  snoozeTask: (input: TaskSnoozeInput) => request<void>('PUT', '/task-snoozes', taskSnoozeInput(input)),
  clearTaskSnooze: (input: TaskSnoozeClearInput) => request<void>('POST', '/task-snoozes/clear', taskSnoozeClearInput(input)),
  crewStatementLink: (id: number) => request<{ token: string }>('POST', `/crew-contacts/${id}/statement-link`),
  revokeCrewStatementLink: (id: number) => request<void>('DELETE', `/crew-contacts/${id}/statement-link`),
  crewScheduleLink: (id: number) => request<{ token: string }>('POST', `/crew-contacts/${id}/schedule-link`),
  revokeCrewScheduleLink: (id: number) => request<void>('DELETE', `/crew-contacts/${id}/schedule-link`),
  listCaseSchedule: (caseId: number) => request<CaseCrewAssignment[]>('GET', `/cases/${caseId}/schedule`),
  createCrewAssignment: (caseId: number, input: CrewAssignmentInput) =>
    request<CrewAssignment>('POST', `/cases/${caseId}/schedule`, crewAssignmentInput(input)),
  updateCrewAssignment: (id: number, input: CrewAssignmentInput) => request<CrewAgreedPaySaved>('PUT', `/schedule/${id}`, crewAssignmentInput(input)),
  setCrewAgreedPay: (id: number, agreedPay: number | null, dayRate?: number) =>
    request<CrewAgreedPaySaved>('PUT', `/schedule/${id}/agreed-pay`, crewAgreedPayInput(dayRate ? { agreedPay: null, dayRate } : { agreedPay })),
  deleteCrewAssignment: (id: number) => request<void>('DELETE', `/schedule/${id}`),
  setCrewLaborDay: (id: number, workOn: string, input: CrewLaborDayInput) =>
    request<CrewAssignment>('PUT', `/schedule/${id}/labor-days/${workOn}`, crewLaborDayInput(input)),
  deleteCrewLaborDay: (id: number, workOn: string) => request<CrewAssignment>('DELETE', `/schedule/${id}/labor-days/${workOn}`),
  resolveCrewReschedule: (id: number, accept: boolean) =>
    request<CrewAssignment>('POST', `/schedule/${id}/reschedule/${accept ? 'accept' : 'dismiss'}`),
  resolveCrewUnfinished: (id: number, input: CrewUnfinishedResolveInput) =>
    request<CrewAssignment>('POST', `/schedule/${id}/unfinished/resolve`, crewUnfinishedResolveInput(input)),
  setCrewHandoffHidden: (id: number, input: CrewHandoffHiddenInput) =>
    request<CrewAssignment>('PUT', `/schedule/${id}/handoff-hidden`, crewHandoffHiddenInput(input)),
  setCrewDoneConfirmed: (id: number, input: CrewDoneConfirmInput) =>
    request<CrewAssignment>('PUT', `/schedule/${id}/done-confirmed`, crewDoneConfirmInput(input)),
  requestCrewRework: (id: number, input: CrewReworkInput) => request<CrewAssignment>('POST', `/schedule/${id}/rework`, crewReworkInput(input)),
  listDueTodos: () => request<Todo[]>('GET', '/todos/due'),
  listTodos: (caseId: number) => request<Todo[]>('GET', `/cases/${caseId}/todos`),
  createTodo: (caseId: number, input: TodoInput) => request<Todo>('POST', `/cases/${caseId}/todos`, todoInput(input)),
  createTodos: (caseId: number, input: TodoBulkInput) => request<TodoBulkResult>('POST', `/cases/${caseId}/todos/bulk`, todoBulkInput(input)),
  updateTodo: (id: number, input: TodoInput) => request<Todo>('PUT', `/todos/${id}`, todoInput(input)),
  setTodoDone: (id: number, done: boolean) => request<Todo>('POST', `/todos/${id}/${done ? 'done' : 'reopen'}`),
  deleteTodo: (id: number) => request<void>('DELETE', `/todos/${id}`),
  acknowledgeTodo: (id: number, input: TodoAckInput) => request<Todo>('POST', `/todos/${id}/ack`, todoAckInput(input)),
  listCaseAppointments: (caseId: number) => request<CaseAppointments>('GET', `/cases/${caseId}/appointments`),
  listAppointments: (from: string, to: string) =>
    request<Appointment[]>('GET', `/appointments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  createAppointment: (caseId: number, input: AppointmentInput) =>
    request<Appointment>('POST', `/cases/${caseId}/appointments`, appointmentInput(input)),
  updateAppointment: (id: number, input: AppointmentInput) => request<Appointment>('PUT', `/appointments/${id}`, appointmentInput(input)),
  deleteAppointment: (id: number) => request<void>('DELETE', `/appointments/${id}`),
  resolveAppointmentReschedule: (id: number, accept: boolean) =>
    request<Appointment>('POST', `/appointments/${id}/reschedule/${accept ? 'accept' : 'dismiss'}`),
  replyAppointment: (token: string, id: number, input: AppointmentReplyInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/appointments/${id}/reply`, appointmentReplyInput(input)),
  completeClientTodo: (token: string, id: number, input: ClientTodoDoneInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/todos/${id}/done`, clientTodoDoneInput(input)),
  listClientItems: (caseId: number) => request<CaseClientItems>('GET', `/cases/${caseId}/client-items`),
  createClientItem: (caseId: number, input: ClientItemInput) => request<ClientItem>('POST', `/cases/${caseId}/client-items`, clientItemInput(input)),
  updateClientItem: (id: number, input: ClientItemInput) => request<ClientItem>('PUT', `/client-items/${id}`, clientItemInput(input)),
  deleteClientItem: (id: number) => request<void>('DELETE', `/client-items/${id}`),
  listOpenMaterialOrders: () => request<OpenMaterialOrders>('GET', '/material-orders'),
  listMaterialOrders: (caseId: number) => request<CaseMaterialOrders>('GET', `/cases/${caseId}/material-orders`),
  createMaterialOrder: (caseId: number, input: MaterialOrderInput) => request<MaterialOrder>('POST', `/cases/${caseId}/material-orders`, materialOrderInput(input)),
  updateMaterialOrder: (id: number, input: MaterialOrderInput) => request<MaterialOrder>('PUT', `/material-orders/${id}`, materialOrderInput(input)),
  markMaterialOrderArrived: (id: number) => request<MaterialOrder>('POST', `/material-orders/${id}/arrived`),
  reopenMaterialOrder: (id: number) => request<MaterialOrder>('POST', `/material-orders/${id}/reopen`),
  deleteMaterialOrder: (id: number) => request<void>('DELETE', `/material-orders/${id}`),
  createMaterialOrderExpense: (id: number, input: ExpenseInput) => request<MaterialOrder>('POST', `/material-orders/${id}/expense`, expenseInput(input)),
  markClientItem: (token: string, id: number, status: ClientItemStatus) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/client-items/${id}/status`, clientItemStatusInput({ status })),
  listBeforeAfter: (caseId: number) => request<CaseBeforeAfter>('GET', `/cases/${caseId}/before-after`),
  createBeforeAfter: (caseId: number, input: BeforeAfterPairInput) =>
    request<BeforeAfterPair>('POST', `/cases/${caseId}/before-after`, beforeAfterPairInput(input)),
  updateBeforeAfter: (id: number, input: BeforeAfterPairInput) => request<BeforeAfterPair>('PUT', `/before-after/${id}`, beforeAfterPairInput(input)),
  deleteBeforeAfter: (id: number) => request<void>('DELETE', `/before-after/${id}`),
  reorderBeforeAfter: (caseId: number, pairIds: number[]) =>
    request<BeforeAfterPair[]>('PUT', `/cases/${caseId}/before-after/order`, beforeAfterOrderInput({ pairIds })),
  caseFeedback: (caseId: number) => request<CaseFeedback>('GET', `/cases/${caseId}/feedback`),
  recordFeedbackReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/feedback-reminded`),
  warrantyCheckin: (caseId: number) => request<WarrantyCheckin>('GET', `/cases/${caseId}/warranty-checkin`),
  recordWarrantyCheckin: (caseId: number) => request<WarrantyCheckin>('POST', `/cases/${caseId}/warranty-checkin-sent`),
  listFeedback: () => request<StudioFeedback[]>('GET', '/feedback'),
  submitFeedback: (token: string, input: ClientFeedbackInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/feedback`, clientFeedbackInput(input)),
  caseHandover: (caseId: number) => request<CaseHandover>('GET', `/cases/${caseId}/handover`),
  createHandoverItem: (caseId: number, input: HandoverItemInput) =>
    request<HandoverItem>('POST', `/cases/${caseId}/handover-items`, handoverItemInput(input)),
  updateHandoverItem: (id: number, input: HandoverItemInput) => request<HandoverItem>('PUT', `/handover-items/${id}`, handoverItemInput(input)),
  deleteHandoverItem: (id: number) => request<void>('DELETE', `/handover-items/${id}`),
  handoverLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/handover-link`),
  recordHandoverReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/handover-reminded`),
  markHandoverReceived: (token: string, id: number, received: boolean, seen: string[] = []) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/handover-items/${id}/received`, { received, seen }),
  dayReminders: (day: string) => request<DayReminders>('GET', `/day-reminders?day=${encodeURIComponent(day)}`),
  progressLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/progress-link`),
  getPeerLink: (caseId: number) => request<{ token: string }>('GET', `/cases/${caseId}/peer-link`),
  createPeerLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/peer-link`),
  renewPeerLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/peer-link/renew`),
  revokePeerLink: (caseId: number) => request<{ token: string }>('DELETE', `/cases/${caseId}/peer-link`),
  clientTodos: (caseId: number) => request<CaseClientTodo[]>('GET', `/cases/${caseId}/client-todos`),
  getSettlement: (caseId: number) => request<SettlementOverview>('GET', `/cases/${caseId}/settlement`),
  issueSettlement: (caseId: number) => request<SettlementRecord>('POST', `/cases/${caseId}/settlement`),
  recordSettlementReminder: (id: number) => request<SettlementRecord>('POST', `/settlements/${id}/reminded`),
  createClientRefund: (caseId: number, input: ClientRefundInput) => request<ClientRefund>('POST', `/cases/${caseId}/refunds`, clientRefundInput(input)),
  updateClientRefundInvoice: (id: number, input: ClientRefundInvoiceInput) => request<ClientRefund>('PATCH', `/refunds/${id}`, clientRefundInvoiceInput(input)),
  deleteClientRefund: (id: number, reason: string) => request<void>('POST', `/refunds/${id}/delete`, clientRefundDeleteInput({ reason })),
  recordShareLinkSent: (token: string) => request<void>('POST', `/share-links/${encodeURIComponent(token)}/sent`),
  revokeShareLink: (token: string) => request<void>('DELETE', `/share-links/${encodeURIComponent(token)}`),

  getShare: (token: string) => request<ShareView | CrewStatementShare | CrewScheduleShare | ClientIntakeShare>('GET', `/share/${encodeURIComponent(token)}`),
  getShareTodosLeft: (token: string) => request<ShareTodosLeft>('GET', `/share/${encodeURIComponent(token)}/todos`),
  getShareFinal: (token: string) => request<AgreedDesign>('GET', `/share/${encodeURIComponent(token)}/final`),
  getShareClosing: (token: string) => request<ShareClosing>('GET', `/share/${encodeURIComponent(token)}/closing`),
  confirmShare: (token: string, name: string, extra: { signature?: string; seen?: string[] } = {}) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/confirm`, { name, ...extra }),
  confirmCrewChanges: (token: string, seen: string) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/changes-seen`, crewChangesSeenInput({ seen })),
  confirmDrawingView: (token: string, input: DrawingViewInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/drawing-views`, drawingViewInput(input)),
  answerSelections: (token: string, name: string, answers: SelectionAnswers) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/confirm`, { name, ...answers, replies: answers.replies.map(selectionReplyInput) }),
  takeBackSelection: (token: string, selectionId: number, input: SelectionTakeBackInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/selections/${selectionId}/take-back`, selectionTakeBackInput(input)),
  uploadSharePhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/photos`, form)
  },
  uploadCrewPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-photos`, form)
  },
  uploadCrewHandoffPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-photos?for=handoff`, form)
  },
  uploadPunchFixPhoto: (token: string, itemId: number, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/punch-items/${itemId}/photos`, form)
  },
  reportPunchFix: (token: string, itemId: number, input: PunchFixInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/punch-items/${itemId}/fix`, punchFixInput(input)),
  uploadCrewRequestPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-request-photos`, form)
  },
  submitCrewRequest: (token: string, input: CrewRequestInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-requests`, crewRequestInput(input)),
  uploadCrewIssuePhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-issue-photos`, form)
  },
  uploadCrewPhotoItemPhoto: (token: string, itemId: number, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/photo-items/${itemId}/photos`, form)
  },
  removeCrewDonePhoto: (token: string, photoId: number) => request<ShareView>('POST', `/share/${token}/done-photos/${photoId}/remove`),
  removeCrewPhotoItemPhoto: (token: string, itemId: number, photoId: number) =>
    request<void>('POST', `/share/${encodeURIComponent(token)}/photo-items/${itemId}/photos/${photoId}/remove`),
  submitCrewIssue: (token: string, input: CrewIssueInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-issues`, crewIssueInput(input)),
  withdrawCrewIssue: (token: string, id: number) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-issues/${id}/withdraw`),
  uploadCrewClaimPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-claim-photos`, form)
  },
  submitCrewClaim: (token: string, input: CrewClaimInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-claims`, crewClaimInput(input)),
  withdrawCrewClaim: (token: string, id: number) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-claims/${id}/withdraw`),
  reportCrewDone: (token: string, input: CrewDoneInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/done`, crewDoneInput(input)),
  reportCrewLeftoverDone: (token: string, input: CrewLeftoverInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/leftover-done`, crewLeftoverInput(input)),
  reportCrewReworkDone: (token: string, input: CrewReworkDoneInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/rework-done`, crewReworkDoneInput(input)),
  acknowledgeCrewPay: (token: string, input: CrewPayAckInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/pay-ack`, crewPayAckInput(input)),
  reportCrewLaborDay: (token: string, input: CrewLaborReportInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/labor-days`, crewLaborReportInput(input)),
  requestCrewReschedule: (token: string, input: CrewRescheduleInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/reschedule`, crewRescheduleInput(input)),
  reportRepair: (token: string, input: RepairInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/repairs`, repairInput(input)),
  submitClientRequest: (token: string, input: ClientRequestInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/requests`, clientRequestInput(input)),
  confirmCrewScheduleVisit: (token: string, visitId: number, name: string, seen: string[] = []) =>
    request<CrewScheduleShare>('POST', `/share/${encodeURIComponent(token)}/visits/${visitId}/confirm`, { name, seen }),
  reportCrewScheduleLabor: (token: string, visitId: number, input: CrewScheduleLaborInput) =>
    request<CrewScheduleShare>('POST', `/share/${encodeURIComponent(token)}/visits/${visitId}/labor`, crewScheduleLaborInput(input)),
  setCrewScheduleInsurance: (token: string, input: CrewInsuranceInput) =>
    request<CrewScheduleShare>('POST', `/share/${encodeURIComponent(token)}/insurance`, crewInsuranceInput(input)),
  replyCrewStatement: (token: string, input: CrewStatementReplyInput) =>
    request<CrewStatementShare>('POST', `/share/${encodeURIComponent(token)}/statement-reply`, crewStatementReplyInput(input)),
  uploadTransferPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/transfer-photos`, form)
  },
  reportTransfer: (token: string, input: TransferReportInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/transfer`, transferReportInput(input)),
  rejectShare: (token: string, name: string, reason: string) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/reject`, { name, reason }),
}

export const fullExportUrl = '/api/export'

export const latestAutoBackupUrl = '/api/backups/latest'

export function ledgerExportUrl(month: string): string {
  return `/api/ledger.csv?month=${encodeURIComponent(month)}`
}

export function acceptedMarginsExportUrl(month: string): string {
  return `/api/reports/accepted-margins.csv?month=${encodeURIComponent(month)}`
}

export function taxPeriodExportUrl(period: string): string {
  return `/api/reports/tax-period.csv?period=${encodeURIComponent(period)}`
}

export function caseExportUrl(caseId: number): string {
  return `/api/cases/${caseId}/export`
}

export function quoteXlsxUrl(quoteId: number): string {
  return `/api/quotes/${quoteId}/quote.xlsx`
}

export function changeOrderXlsxUrl(orderId: number): string {
  return `/api/change-orders/${orderId}/change-order.xlsx`
}

export function casePhotosUrl(caseId: number): string {
  return `/api/cases/${caseId}/photos.zip`
}

export function photoUrl(id: number): string {
  return `/api/photos/${id}`
}

export function thumbUrl(url: string): string {
  return `${url}?size=thumb`
}

export type SignatureKind = 'quote' | 'change_order' | 'acceptance' | 'settlement' | 'drawing' | 'handover' | 'design_agreement' | 'construction_contract'

export function signatureUrl(kind: SignatureKind, id: number): string {
  return `/api/signatures/${kind}/${id}`
}

export function shareSignatureUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/signature`
}

export function shareProgressSignatureUrl(token: string, kind: 'quote' | 'change_order', id: number): string {
  return `/api/share/${encodeURIComponent(token)}/signatures/${kind}/${id}`
}

export function documentFileUrl(id: number): string {
  return `/api/documents/${id}/file`
}

export function shareDocumentUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/document`
}

export function shareProgressDocumentUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/documents/${id}`
}

export function crewVisitCalendarUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/calendar.ics`
}

export function crewScheduleCalendarUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/schedule.ics`
}

export function appointmentCalendarUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/appointments/${id}/calendar.ics`
}

export function sharePhotoUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/photos/${id}`
}

const leadPaths: Record<LeadKind, { path: string; resume: string }> = {
  intake: { path: '/client-intakes', resume: 'resume' },
  case: { path: '/cases', resume: 'unarchive' },
}

export const leadApi = {
  board: () => request<LeadBoard>('GET', '/leads'),
  stale: () => request<StaleLead[]>('GET', '/leads/stale'),
  pause: (kind: LeadKind, id: number, reason: string) => request<void>('POST', `${leadPaths[kind].path}/${id}/pause`, leadPauseInput({ reason })),
  resume: (kind: LeadKind, id: number) => request<void>('POST', `${leadPaths[kind].path}/${id}/${leadPaths[kind].resume}`),
}

export const studioLogoApi = {
  get: () => request<{ logo: StudioLogo | null }>('GET', '/studio/logo'),
  save: (file: File) => {
    const form = new FormData()
    form.append('logo', file)
    return request<{ logo: StudioLogo | null }>('PUT', '/studio/logo', form)
  },
  remove: () => request<{ logo: StudioLogo | null }>('DELETE', '/studio/logo'),
}

export function studioLogoUrl(logo: StudioLogo): string {
  return `/api/studio-logo/${logo.version}`
}

export const intakeApi = {
  list: () => request<ClientIntake[]>('GET', '/client-intakes'),
  get: (id: number) => request<ClientIntake>('GET', `/client-intakes/${id}`),
  create: (input: ClientIntakeCreateInput) => request<ClientIntake>('POST', '/client-intakes', clientIntakeCreateInput(input)),
  disable: (id: number) => request<ClientIntake>('POST', `/client-intakes/${id}/disable`),
  enable: (id: number) => request<ClientIntake>('POST', `/client-intakes/${id}/enable`),
  recordReminder: (id: number) => request<ClientIntake>('POST', `/client-intakes/${id}/reminded`),
  setMeeting: (id: number, input: IntakeMeetingInput) => request<ClientIntake>('PUT', `/client-intakes/${id}/meeting`, intakeMeetingInput(input)),
  createCase: (id: number, input: CaseInput) => request<Case>('POST', `/client-intakes/${id}/case`, caseInput(input)),
  submit: (token: string, input: ClientIntakeInput) =>
    request<ClientIntakeShare>('PUT', `/share/${encodeURIComponent(token)}/intake`, clientIntakeInput(input)),
  uploadPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/intake-photos`, form)
  },
}

export function intakePhotoUrl(id: number): string {
  return `/api/client-intake-photos/${id}`
}

export function shareIntakePhotoUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/intake-photos/${id}`
}

export const materialsApi = {
  list: () => request<Material[]>('GET', '/materials'),
  get: (id: number) => request<Material>('GET', `/materials/${id}`),
  create: (input: MaterialInput) => request<Material>('POST', '/materials', materialInput(input)),
  update: (id: number, input: MaterialInput) => request<Material>('PUT', `/materials/${id}`, materialInput(input)),
  delete: (id: number) => request<void>('DELETE', `/materials/${id}`),
  toSelection: (caseId: number, materialId: number) => request<SelectionInput>('POST', `/cases/${caseId}/selection-from-material/${materialId}`),
  toProposalItem: (caseId: number, materialId: number) => request<ProposalItemInput>('POST', `/cases/${caseId}/proposal-item-from-material/${materialId}`),
  saveProposalItem: (itemId: number, input: SelectionTradeInput) => request<SavedMaterial>('POST', `/proposal-items/${itemId}/material`, selectionTradeInput(input)),
  saveSelection: (selectionId: number) => request<SavedMaterial>('POST', `/selections/${selectionId}/material`),
  uploadPhoto: (file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', '/material-photos', form)
  },
}

export const estimatesApi = {
  list: (caseId: number) => request<CaseEstimates>('GET', `/cases/${caseId}/estimates`),
  start: (caseId: number) => request<Estimate>('POST', `/cases/${caseId}/estimates`),
  suggest: (caseId: number, basis: Pick<EstimateInput, 'areaMilli' | 'houseType' | 'level'>) =>
    request<EstimateSuggestion>('GET', `/cases/${caseId}/estimate-suggestion?areaMilli=${basis.areaMilli}&houseType=${basis.houseType}&level=${basis.level}`),
  update: (id: number, input: EstimateInput) => request<Estimate>('PUT', `/estimates/${id}`, estimateInput(input)),
  remove: (id: number) => request<void>('DELETE', `/estimates/${id}`),
  send: (id: number) => request<Estimate>('POST', `/estimates/${id}/send`),
  withdraw: (id: number) => request<Estimate>('POST', `/estimates/${id}/withdraw`),
}

export const needsApi = {
  list: (caseId: number) => request<NeedList>('GET', `/cases/${caseId}/needs`),
  add: (caseId: number, needs: NeedInput[]) => request<NeedList>('POST', `/cases/${caseId}/needs`, needsInput({ needs })),
  update: (id: number, input: NeedInput) => request<NeedList>('PUT', `/needs/${id}`, needInput(input)),
  setStatus: (id: number, input: NeedStatusInput) => request<NeedList>('PUT', `/needs/${id}/status`, needStatusInput(input)),
  remove: (id: number) => request<NeedList>('DELETE', `/needs/${id}`),
  share: (caseId: number) => request<NeedList>('POST', `/cases/${caseId}/needs/share`),
  markReviewed: (caseId: number) => request<NeedList>('POST', `/cases/${caseId}/needs/reviewed`),
  recordReminder: (caseId: number) => request<NeedList>('POST', `/cases/${caseId}/needs/reminded`),
  confirm: (token: string, input: ConfirmNeedsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/needs-confirm`, confirmNeedsInput(input)),
  askChange: (token: string, input: AskNeedsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/needs-ask-change`, askNeedsChangeInput(input)),
}

export const itemSizesApi = {
  ask: (caseId: number, names: string[]) => request<ClientItem[]>('POST', `/cases/${caseId}/client-items/ask-sizes`, clientItemsAskInput({ names })),
  recordAsked: (caseId: number) => request<{ lastRemindedAt: string | null; remindCount: number }>('POST', `/cases/${caseId}/client-items/sizes-asked`),
  markUsed: (caseId: number, input: ClientItemSizesUsedInput) => request<ClientItem[]>('POST', `/cases/${caseId}/client-items/sizes-used`, clientItemSizesUsedInput(input)),
  save: (id: number, input: ClientItemSizeInput) => request<ClientItem>('PUT', `/client-items/${id}/size`, clientItemSizeInput(input)),
  reply: (token: string, id: number, input: ClientItemSizeReplyInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/client-items/${id}/size`, clientItemSizeReplyInput(input)),
}

export const finalDesignApi = {
  get: (caseId: number) => request<FinalDesign>('GET', `/cases/${caseId}/final-design`),
}

export const agendaApi = {
  get: (caseId: number) => request<MeetingAgenda>('GET', `/cases/${caseId}/meeting-agenda`),
  add: (caseId: number, title: string) => request<MeetingAgenda>('POST', `/cases/${caseId}/meeting-agenda/lines`, agendaOwnLineInput({ title })),
  save: (caseId: number, input: AgendaLineInput) => request<MeetingAgenda>('PUT', `/cases/${caseId}/meeting-agenda/lines`, agendaLineInput(input)),
  pick: (caseId: number, lines: AgendaPick[], picked: boolean) => request<MeetingAgenda>('PUT', `/cases/${caseId}/meeting-agenda/picks`, agendaPicksInput({ lines: lines.map(agendaPick), picked })),
  createMeeting: (caseId: number) => request<MeetingNote>('POST', `/cases/${caseId}/meeting-agenda/meetings`),
}

export const outletsApi = {
  list: (caseId: number) => request<OutletList>('GET', `/cases/${caseId}/outlets`),
  add: (caseId: number, outlets: OutletInput[]) => request<OutletList>('POST', `/cases/${caseId}/outlets`, outletsInput({ outlets })),
  update: (id: number, input: OutletInput) => request<OutletList>('PUT', `/outlets/${id}`, outletInput(input)),
  remove: (id: number) => request<OutletList>('DELETE', `/outlets/${id}`),
  sources: (caseId: number) => request<ListSource[]>('GET', `/cases/${caseId}/outlets/sources`),
  share: (caseId: number) => request<OutletList>('POST', `/cases/${caseId}/outlets/share`),
  markReviewed: (caseId: number) => request<OutletList>('POST', `/cases/${caseId}/outlets/reviewed`),
  recordReminder: (caseId: number) => request<OutletList>('POST', `/cases/${caseId}/outlets/reminded`),
  confirm: (token: string, input: ConfirmOutletsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/outlets-confirm`, confirmOutletsInput(input)),
  askChange: (token: string, input: AskOutletsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/outlets-ask-change`, askOutletsChangeInput(input)),
}

export const cabinetsApi = {
  list: (caseId: number) => request<CabinetList>('GET', `/cases/${caseId}/cabinets`),
  add: (caseId: number, cabinets: CabinetInput[]) => request<CabinetList>('POST', `/cases/${caseId}/cabinets`, cabinetsInput({ cabinets })),
  update: (id: number, input: CabinetInput) => request<CabinetList>('PUT', `/cabinets/${id}`, cabinetInput(input)),
  remove: (id: number) => request<CabinetList>('DELETE', `/cabinets/${id}`),
  sources: (caseId: number) => request<ListSource[]>('GET', `/cases/${caseId}/cabinets/sources`),
  share: (caseId: number) => request<CabinetList>('POST', `/cases/${caseId}/cabinets/share`),
  markReviewed: (caseId: number) => request<CabinetList>('POST', `/cases/${caseId}/cabinets/reviewed`),
  recordReminder: (caseId: number) => request<CabinetList>('POST', `/cases/${caseId}/cabinets/reminded`),
  confirm: (token: string, input: ConfirmCabinetsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/cabinets-confirm`, confirmCabinetsInput(input)),
  askChange: (token: string, input: AskCabinetsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/cabinets-ask-change`, askCabinetsChangeInput(input)),
}

export const surfacesApi = {
  get: (caseId: number) => request<SurfaceSchedule>('GET', `/cases/${caseId}/surfaces`),
  save: (caseId: number, surfaces: SurfaceInput[]) => request<SurfaceSchedule>('PUT', `/cases/${caseId}/surfaces`, surfacesInput({ surfaces })),
}

export const designStepsApi = {
  schedule: (caseId: number) => request<DesignSchedule>('GET', `/cases/${caseId}/design-steps`),
  start: (caseId: number, startOn: string) => request<DesignSchedule>('POST', `/cases/${caseId}/design-steps/defaults`, designStepsStartInput({ startOn })),
  add: (caseId: number, input: DesignStepInput) => request<DesignSchedule>('POST', `/cases/${caseId}/design-steps`, designStepInput(input)),
  setDone: (caseId: number, stepIds: number[], done: boolean) =>
    request<DesignSchedule>('POST', `/cases/${caseId}/design-steps/done`, designStepsDoneInput({ stepIds, done })),
  update: (id: number, input: DesignStepUpdateInput) => request<DesignSchedule>('PUT', `/design-steps/${id}`, designStepUpdateInput(input)),
  skip: (id: number, skipped: boolean) => request<DesignSchedule>('POST', `/design-steps/${id}/skip`, designStepSkipInput({ skipped })),
  remove: (id: number) => request<DesignSchedule>('DELETE', `/design-steps/${id}`),
  acknowledgeDates: (token: string, dates: SeenDesignDate[]) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/design-dates-seen`, designDatesSeenInput({ dates })),
}

export const crewPricesApi = {
  list: (caseId: number) => request<CaseCrewPrices>('GET', `/cases/${caseId}/crew-prices`),
  ask: (caseId: number, input: CrewPriceAskInput) => request<CaseCrewPrices>('POST', `/cases/${caseId}/crew-prices`, crewPriceAskInput(input)),
  markSeen: (caseId: number, quotes: CrewPriceSeen[]) => request<CaseCrewPrices>('POST', `/cases/${caseId}/crew-prices/seen`, crewPriceSeenInput({ quotes })),
  askMore: (requestId: number, crewContactIds: number[]) => request<CaseCrewPrices>('POST', `/crew-price-requests/${requestId}/crews`, crewPriceCrewsInput({ crewContactIds })),
  updateQuantities: (requestId: number, lines: CrewPriceQuantity[]) => request<CaseCrewPrices>('PUT', `/crew-price-requests/${requestId}/quantities`, crewPriceQuantitiesInput({ lines })),
  remove: (requestId: number) => request<CaseCrewPrices>('DELETE', `/crew-price-requests/${requestId}`),
  use: (quoteId: number, revision: number, used: boolean) => request<CaseCrewPrices>('POST', `/crew-price-quotes/${quoteId}/use`, crewPriceUseInput({ revision, used })),
  renewLink: (quoteId: number) => request<CaseCrewPrices>('POST', `/crew-price-quotes/${quoteId}/link`),
  reply: (token: string, input: CrewPriceReplyInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-price`, crewPriceReplyInput(input)),
}

export const workOrdersApi = {
  draft: (visitId: number) => request<CrewWorkOrderDraft>('GET', `/schedule/${visitId}/work-order-draft`),
  save: (visitId: number, input: CrewWorkOrderInput) => request<CrewAssignment>('POST', `/schedule/${visitId}/work-orders`, crewWorkOrderInput(input)),
  withdraw: (visitId: number, id: number) => request<CrewAssignment>('DELETE', `/schedule/${visitId}/work-orders/${id}`),
  skip: (visitId: number, sourceKeys: string[]) => request<CrewAssignment>('POST', `/schedule/${visitId}/work-orders/skip`, crewWorkOrderSkipInput({ sourceKeys })),
  confirm: (token: string, id: number, name: string) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/work-orders/${id}/confirm`, workOrderConfirmInput({ name })),
  object: (token: string, id: number, input: CrewWorkOrderObjectionInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/work-orders/${id}/object`, crewWorkOrderObjectionInput(input)),
}

export function materialPhotoUrl(id: number): string {
  return `/api/material-photos/${id}`
}

export function annualSummaryExportUrl(year: string): string {
  return `/api/reports/annual.csv?year=${encodeURIComponent(year)}`
}

export function payeeAnnualExportUrl(year: string): string {
  return `/api/reports/payees.csv?year=${encodeURIComponent(year)}`
}
