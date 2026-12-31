export type LineItem = {
  trade: string
  name: string
  unit: string
  quantityMilli: number
  unitPrice: number
  brandModel: string
  note: string
  unitCost?: number
  selectionId?: number
  space?: string
  outletKind?: string
  outletCount?: number
  cabinetKind?: string
  cabinetWidthCm?: number
  lightKind?: string
  lightAmount?: number
  doorKind?: string
  doorCount?: number
  airconKind?: string
  airconCount?: number
  surfaceKind?: string
  surfaceAmount?: number
  listDetail?: string
  selectionDelta?: number
  selectionUnitDelta?: number
  selectionSpecBefore?: string
  usualPrice?: number
  usualCost?: number
}

export type LineItemView = LineItem & { amount: number }

export type PermitStage = '' | 'reviewing' | 'approved' | 'certified'

export type CaseInput = {
  name: string
  clientName: string
  clientPhone: string
  address: string
  areaPing: number
  needsPermit: boolean
  permitStage: PermitStage
  notes: string
  warrantyStart: string
  warrantyMonths: number
  startOn: string
  finishOn: string
  siteRules: string
  offWeekdays: number[]
  workOnHolidays: boolean
  extraOffDates: string[]
  workHours: string
  budget?: number
}

export type NewCaseInput = CaseInput & { key: string }

export type OffDay = { date: string; reason: string }

export type WorkCalendar = { offWeekdays: number[]; offDates: OffDay[] }

export type Warranty = {
  startsOn: string
  endsOn: string
  daysLeft: number
  status: 'active' | 'expiring' | 'expired'
}

export type CaseSummary = {
  crewFixes?: CrewFixWait[]
  confirmedQuoteTotal: number
  approvedChangeTotal: number
  pendingChangeTotal: number
  contractTotal: number
  contractTax?: number
  taxRate?: number
  changeOrderPercent: number
  changeOrderWarning: boolean
  paidTotal: number
  overduePaymentsCount: number
  signedDocumentsCount: number
  openPunchItems: number
  pendingSelections: number
  expenseTotal?: number
  overdueTodos?: number
  todosDue?: number
  retentionDue?: number
  billingReady?: number
  openRepairs?: number
  openDefectReports?: number
  changeReplyOverdue?: number
  designFeeTotal?: number
  designPaidTotal?: number
  quoteWaitingDays: number | null
  clientTodos?: number
  overdueClientTodos?: number
  clientRemindsDue?: number
  clientRemindsExpired?: number
  openClientRequests?: number
  needsToReview?: number
  outletsToReview?: number
  outletRemindsDue?: number
  cabinetsToReview?: number
  lightsToReview?: number
  doorsToReview?: number
  airconsToReview?: number
  listsAsked?: ('needs' | 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons')[]
  proposalsAsked?: number[]
  cabinetRemindsDue?: number
  lightRemindsDue?: number
  doorRemindsDue?: number
  airconRemindsDue?: number
  sizesToReview?: number
  crewPricesBack?: number
  crewPricesOpenIn?: number
  workOrdersQuestioned?: number[]
  crewPayUnset?: number[]
  addedAfterDone?: AddedWork[]
  profitDrop?: ProfitDrop
  stillDesigning?: boolean
  openQuoteQuestions?: number
  openAgreementQuestions?: number
  openContractQuestions?: number
  openSelectionQuestions?: number
  openDrawingQuestions?: number
  openMeetingQuestions?: number
  openSettlementQuestions?: number
  depositsOutstanding?: number
  overdueDeposits?: number
  depositsMissingRefundDate?: number
  openCrewRequests?: number
  nextCrewRequest?: NextCrewRequest
  weeklyReport?: WeeklyReportState
  deliveriesToday?: MaterialDelivery[]
  openCrewIssues?: number
  waitingCrewIssues?: number
  appointmentRequests?: number
  paymentOverdueDays?: number
  paymentOverdueCount?: number
  overdueTransferReported?: number
  pendingTransferReports?: number
  pendingCrewClaims?: number
  overdueCrewReports?: number
  clientItemsDue?: number
  materialOrdersOverdue?: number
  materialOrdersLate?: number
  materialOrdersBlocking?: number
  quoteExpiresInDays?: number | null
  refundedTotal?: number
  overpaymentDue?: number
  drawingsWaiting?: number
  drawingRemindsDue?: number
  drawingRemindsBlocking?: number
  selectionRemindsDue?: number
  feedbackDue?: number
  invoiceReady?: number
  unpaidLabor?: number
  unpaidLaborAmount?: number
  unpaidLaborScheduleId?: number
  crewInsuranceDue?: number
  warrantyCheckinDue?: number
  crewDoneToConfirm?: number
  crewInsuranceContactIds?: number[]
  keysToCollect?: KeysToCollect[]
  noticeOutdated?: boolean
  delayRisks?: DelayRisk[]
  crewReadiness?: CrewReadiness[]
  unseenDrawings?: UnseenDrawing[]
  unseenCrewChanges?: UnseenCrewChange[]
  crewReschedules?: CrewRescheduleAsk[]
  crewDatesUntold?: UntoldCrewDates[]
  standInAnswers?: StandInAnswer[]
  crewChangeDrafts?: number[]
  changeDrafts?: number[]
  outdatedCreditQuotes?: number[]
  crewResultsToTell?: number[]
  changeOrdersToShift?: number[]
  selectionsToRedo?: number
  selectionsToPrice?: number
  selectionPrices?: { id: number; owed: number }[]
  selectionsToOrder?: DueSelectionOrder[]
  selectionDecisions?: OpenDecision[]
  unsentShares?: number
  unsentEdits?: number
  unsentSharesBlocking?: number
  payablesDue?: number
  payablesDueAmount?: number
  payablesDueOn?: string
  designStepsDue?: DueDesignStep[]
  waitingSince?: Record<string, string>
  firstReportedMilestoneId?: number
}

export type MaterialDelivery = { id: number; item: string; vendor?: string }

export type NextCrewRequest = { item: string; quantity?: string; neededOn?: string }

export type DelayRisk = {
  kind: 'finishSoon' | 'afterFinish' | 'unreported'
  assignmentId?: number
  trade?: string
  crewName?: string
  endsOn?: string
  finishOn?: string
  workdaysLeft?: number
  unfinished?: number
}

export type ReadinessGap = {
  kind: 'selections' | 'selection_options' | 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons' | 'material' | 'drawing' | 'rework' | 'unreported' | 'photos' | 'issue' | 'drawing_update' | 'drawing_missing' | 'crew' | 'keys'
    | 'quote' | 'change_order' | 'needs' | 'proposal' | 'sizes' | 'sizes_changed' | 'selection_price' | 'needs_review' | 'outlets_review' | 'cabinets_review' | 'lights_review' | 'doors_review' | 'aircons_review' | 'surfaces'
  id?: number
  trade?: string
  names?: string[]
  dueOn?: string
  sent?: boolean
  edited?: boolean
  asked?: boolean
  count?: number
  reason?: string
  beforeSigning?: boolean
  holder?: KeyHolder
  arranged?: boolean
  undecided?: number
  leftOpen?: boolean
}

export type FinalKind = 'quote' | 'change_orders' | 'needs' | 'proposal' | 'drawings' | 'selections' | 'outlets' | 'lights' | 'doors' | 'aircons' | 'cabinets' | 'sizes' | 'surfaces'

export type FinalCrew = { assignmentId: number; trade: string; startsOn: string }

export type OpenFinalItem = ReadinessGap & { crew: FinalCrew | null }

export type FinalRecord = { id: number; title: string; detail?: string; version?: number; at: string | null; by: string; inPerson?: boolean }

export type FinalGroup = { kind: FinalKind; records: FinalRecord[] }

export type FinalDesign = {
  open: OpenFinalItem[]
  unsigned: { id: number; title: string }[]
  settled: FinalGroup[]
  absent: FinalKind[]
  needsLeft?: NeedLeft[]
  needsUnlinked?: number
}

export type AgendaOutcome = '' | 'talked' | 'later'

export type AgendaLine = {
  key: string
  kind: FinalKind | 'need' | 'request' | 'design_agreement' | 'promise' | 'own' | 'intake'
  id?: number
  title: string
  source?: NonNullable<ClientRequest['sourceKind']>
  gap?: ReadinessGap
  crew: FinalCrew | null
  dueOn?: string
  forClient: boolean
  outcome: AgendaOutcome
  decision: string
  deferred?: boolean
  lastNote?: string
  talked?: boolean
  closed?: boolean
  picked: boolean
  leaving?: boolean
  options?: AgendaOption[]
  inPersonAt?: string
  inPersonUndo?: boolean
  token?: string
}

export type MeetingAgenda = {
  lines: AgendaLine[]
  next: { title: string; startsOn: string; startsAt: string } | null
  lastMeeting: { id: number; heldOn: string; title: string; body: string } | null
  firstMeeting?: boolean
  samples?: BorrowedSample[]
}

export type AgendaOwnLineInput = { title: string }

export type AgendaLineInput = { key: string; title: string; outcome: AgendaOutcome; decision: string; move: '' | 'first' | 'last' }

export type AgendaPick = { key: string; title: string }

export type AgendaPicksInput = { lines: AgendaPick[]; picked: boolean }

export type AgreedSelection = { item: string; spec: string; note?: string; photoIds: number[]; surfaces?: string[]; priceOpen?: boolean; priceSent?: boolean; reopened?: boolean; changing?: boolean; inPerson?: boolean }

export type AgreedSpace = { space: string; selections: AgreedSelection[]; cabinets: CabinetLine[]; outlets: OutletLine[]; lights: LightLine[]; doors: DoorLine[]; aircons: AirconLine[] }

export type AgreedDocument = { kind: FinalKind; title: string; detail?: string; version?: number; at: string | null; by: string; documentId?: number; reopened?: boolean; asked?: boolean; undecided?: number }

export type AgreedDesign = {
  spaces: AgreedSpace[]
  sizes: { name: string; quantity: number; size: string; plan: ClientItemPlan }[]
  documents: AgreedDocument[]
}

export type CrewReadiness = {
  assignmentId: number
  trade: string
  crewName?: string
  startsOn: string
  gaps: ReadinessGap[]
}

export type Case = CaseInput & {
  id: number
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  archiveReason?: string
  acceptedAt: string | null
  acceptedBy: string
  acceptanceSigned: boolean
  crewCame?: boolean
  handoverSignedAt?: string | null
  warrantyCheckinSentAt?: string | null
  warranty: Warranty | null
  summary: CaseSummary
  stage?: ProgressStage | null
  unscheduledTrades?: string[]
  constructionFinishedAt?: string
  invoiceInfo?: InvoiceInfo | null
  workCalendar?: WorkCalendar
  budgetQuote?: BudgetQuote | null
  unsignedQuote?: { id: number; version: number; status: 'draft' | 'sent'; total?: number }
  clientLimit?: number
  designStage?: DesignStage | null
  neverConfirmed?: CaseClientTodo[]
  coverPhotoId?: number
  sample?: boolean
}

export type BudgetQuote = {
  quoteId: number
  version: number
  status: QuoteStatus
  total: number
  taxRate: number
  pendingChangeCount?: number
  budgetText?: string
}

export type CatalogInput = {
  trade: string
  name: string
  unit: string
  unitPrice: number
  brandModel: string
  unitCost: number
}

export type CatalogItem = CatalogInput & {
  id: number
  useCount: number
  lastUsedAt?: string | null
}

export type QuoteStatus = 'draft' | 'sent' | 'confirmed' | 'superseded'

export type Quote = {
  id: number
  caseId: number
  version: number
  status: QuoteStatus
  subtotal: number
  discount: number
  taxRate?: number
  tax?: number
  total: number
  items: LineItemView[]
  sentAt: string | null
  confirmedAt: string | null
  confirmedBy: string
  shareToken: string
  createdAt: string
  terms: string
  exclusions?: string[]
  leftOut?: LeftOutItem[]
  signed: boolean
  areaCheck?: QuoteAreaCheck | null
  validUntil: string
  expired: boolean
  lastRemindedAt?: string
  remindCount?: number
  versionDiff?: QuoteVersionDiff
  resentAt?: string
  replacesVersion?: number
  replacedIds?: number[]
  newer?: { id: number; version: number; status: QuoteStatus }
  designCredit?: number
  designCreditApplied?: boolean
  designCreditOutdated?: boolean
  signedDesignFee?: SignedDesignFee
}

export type SignedDesignFee = { agreementId: number; version: number; total: number; unpaid: number; credit: number }

export type QuoteDiffItem = {
  trade: string
  space?: string
  name: string
  unit: string
  quantityMilli: number
  unitPrice: number
  amount: number
  brandModel?: string
  note?: string
  listDetail?: string
  later?: boolean
}

export type QuoteVersionDiff = {
  previousVersion: number
  added: QuoteDiffItem[]
  removed: QuoteDiffItem[]
  changed: { before: QuoteDiffItem; after: QuoteDiffItem }[]
  discountBefore: number
  discountAfter: number
  designCreditBefore?: number
  designCreditAfter?: number
  taxBefore?: number
  taxAfter?: number
  totalBefore: number
  totalAfter: number
  totalDelta: number
  termsChanged?: boolean
  terms?: TextLinesDiff
  exclusions?: TextLinesDiff
  installments?: QuoteInstallmentDiff
  bySpace?: boolean
}

export type QuoteAreaCheck = {
  sourcePing: number
  items: { trade: string; name: string; unit: string; quantityMilli: number }[]
}

export type UsualItem = { key: string; trade: string; name: string; unit: string; quotes: number; lastUnitPrice: number }

export type UsualTrade = { key: string; trade: string; quotes: number; top: UsualItem }

export type QuoteUsualItems = { quotes: number; sameHouseType: boolean; trades: UsualTrade[]; items: UsualItem[]; unneeded: string[]; exclusions?: PastExclusion[]; lessons?: TradeLesson[] }

export type TradeLesson = { key: string; trade: string; cases: number; percent: number }

export type UnneededItemsInput = { keys: string[]; unneeded: boolean }

export type ChangeOrderStatus = 'draft' | 'sent' | 'approved' | 'rejected'

export type ChangeOrder = {
  id: number
  caseId: number
  number: number
  title: string
  reason: string
  status: ChangeOrderStatus
  subtotal?: number
  taxRate?: number
  tax?: number
  total: number
  items: LineItemView[]
  photoIds: number[]
  sentAt: string | null
  decidedAt: string | null
  decidedBy: string
  rejectReason: string
  shareToken: string
  createdAt: string
  signed: boolean
  extraDays: number
  replyDays: number
  replyBy: string
  lastRemindedAt?: string
  remindCount?: number
  billing?: ChangeOrderBilling
  parked?: boolean
  crewAsked?: CrewCost
  shift?: ChangeOrderShift
  revises?: ChangeOrderRef
  revisedBy?: ChangeOrderRef
}

export type ChangeOrderRef = { id: number; number: number; status: ChangeOrderStatus; rejectReason?: string }

export type ChangeOrderShift = CrewDates & { visitId: number; caseName: string; orderIds: number[]; extraDays: number }

export type CrewCost = { trade: string; amount: number; unit: string; quantityMilli: number }

export type ChangeOrderInput = {
  title: string
  reason: string
  items: LineItem[]
  photoIds: number[]
  extraDays: number
  replyDays: number
}

export type PaymentStatus = 'pending' | 'requested' | 'partial' | 'overdue' | 'paid'

export type PaymentMethod = '' | 'transfer' | 'cash' | 'check' | 'other'

export type MilestonePayment = {
  id: number
  paidOn: string
  amount: number
  receiptNo: string
  method?: PaymentMethod
  accountLast5?: string
  invoiceNotNeeded?: boolean
}

export type PaymentInput = {
  paidAmount: number
  paidOn: string
  receiptNo: string
  method: PaymentMethod
  accountLast5: string
}

export type PaymentRecordUpdateInput = {
  method: PaymentMethod
  accountLast5: string
  receiptNo: string
  invoiceNotNeeded: boolean
}

export type PaymentRecordDeleteInput = {
  reason: string
}

export type DeletedPayment = {
  id: number
  paidOn: string
  amount: number
  receiptNo: string
  method?: PaymentMethod
  accountLast5?: string
  reason: string
  deletedAt: string
  creditNoteNo?: string
  originalInvoiceNo?: string
}

export type MethodTotal = { method: PaymentMethod; amount: number; count: number }

export type TransferReport = {
  id: number
  amount: number
  transferredOn: string
  accountLast5: string
  note: string
  reportedBy: string
  reportedAt: string
  photoId?: number
  batchId?: number
  batchTotal?: number
}

export type TransferBatchReceipt = {
  milestoneId: number
  milestoneName: string
  amount: number
  paidOn: string
  shareToken: string
}

export type TransferBatchResult = {
  recorded: number
  receipts: TransferBatchReceipt[]
}

export type TransferReportDismissInput = {
  reason: string
}

export type DismissedTransferReport = {
  amount: number
  transferredOn: string
  reportedAt: string
  reason: string
  dismissedAt: string
}

export type TransferReportInput = {
  amount: number
  transferredOn: string
  accountLast5: string
  note: string
  photoIds: number[]
  bills: TransferBillInput[]
}

export type PaymentMilestone = {
  id: number
  caseId: number
  position: number
  name: string
  label?: string
  amount: number
  percentMilli?: number
  requestedAt: string | null
  dueOn?: string
  dueChangedFrom?: string
  paidAt: string | null
  paidRecordedAt: string | null
  withdrawnAt?: string | null
  paidAmount: number
  waivedAmount?: number
  payments?: MilestonePayment[]
  receiptNo: string
  status: PaymentStatus
  shareToken: string
  adjustments: PaymentAdjustment[]
  retentionMonths?: number
  retentionDueOn?: string
  retentionDue?: boolean
  kind?: MilestoneKind
  designAgreementId?: number
  advanceItems?: AdvanceItem[]
  trigger?: MilestoneTrigger
  transferReports?: TransferReport[]
  dismissedReport?: DismissedTransferReport
  deletedPayments?: DeletedPayment[]
  lastRemindedAt?: string
  remindCount?: number
}

export type BillingTriggerKind = '' | 'trade_start' | 'trade_done' | 'accepted' | 'quote_confirmed' | 'agreement_signed' | 'settled'

export type TradeTriggerKind = 'trade_start' | 'trade_done'

export type MilestoneTrigger = {
  kind: BillingTriggerKind
  trade?: string
  metOn?: string
  ready: boolean
  expectedOn?: string
  reported?: boolean
  implied?: boolean
  settled?: boolean
}

export type MilestoneTriggerInput = {
  kind: BillingTriggerKind
  trade: string
}

export type MilestoneKind = 'construction' | 'design' | 'advance'

export type AdvanceItem = { spentOn: string; payee: string; note: string; amount: number }

export type AdvanceBillInput = { name: string; expenseIds: number[] }

export type RetentionInput = {
  retentionMonths: number
}

export type PaymentAdjustment = {
  changeOrderId: number
  changeOrderNumber: number
  changeOrderTitle: string
  amount: number
}

export type MilestoneInput = { name: string; amount: number; percentMilli?: number }

export type Payments = {
  milestones: PaymentMilestone[]
  suggested: MilestoneInput[]
  designFees: PaymentMilestone[]
  advances: PaymentMilestone[]
  unbilledAdvances: Expense[]
  triggerTrades?: string[]
  splitBase?: MilestoneSplitBase
  extraRevision?: ExtraRevision
  outlook?: PaymentOutlook
  reconciliation?: InstallmentReconciliation
}

export type InstallmentReconciliation = { version: number; total: number; text?: string; otherVersionText: string }

export type PaymentOutlook = { hidden: boolean; estimates: Record<string, string> }

export type PaymentOutlookInput = {
  hidden: boolean
}

export type ExtraRevision = { number: number; name: string; amount: number; tax: number; includedRevisions: number }

export type SiteLog = {
  id: number
  caseId: number
  logDate: string
  summary: string
  concealedWork: boolean
  photoIds: number[]
  stopReason?: StopReason | ''
  fromIntake?: boolean
  onlyMe?: boolean
  createdAt: string
  crews?: string[]
  captions?: PhotoCaptions
}

export type PhotoCaptions = Record<number, string>

export type SiteLogInput = {
  logDate: string
  summary: string
  concealedWork: boolean
  photoIds: number[]
  stopReason?: StopReason | ''
  onlyMe?: boolean
  crews?: string[]
  captions?: PhotoCaptions
}

export type StopReason = 'weather' | 'client_change' | 'material' | 'other'

export type StopDay = { date: string; reason: StopReason }

export type StopDays = { days: StopDay[]; lastChangeOn: string }

export type Photo = { id: number; caseId: number; contentType: string }

export type PunchStatus = 'open' | 'fixed'

export type RepairStatus = 'open' | 'handled'

export type RepairInput = {
  location: string
  description: string
  name: string
  photoIds: number[]
}

export type RepairRequest = {
  id: number
  caseId: number
  location: string
  description: string
  reporter: string
  status: RepairStatus
  createdAt: string
  handledAt: string | null
  photoIds: number[]
}

export type PunchItemInput = {
  location: string
  description: string
  trade: string
  photoIds: number[]
  mark?: PunchMark
}

export type PunchItem = PunchItemInput & {
  id: number
  caseId: number
  status: PunchStatus
  createdAt: string
  fixedAt: string | null
  fixReport?: PunchFixReport | null
  recheck?: PunchRecheck
  reportedFixed?: boolean
  fixedPhotoIds?: number[]
  fromClient?: boolean
}

export type PunchFixReport = {
  by: string
  note: string
  at: string
  photoIds: number[]
}

export type PunchDispatchInput = { trade: string }

export type PunchDispatch = { kind: ShareKind; token: string; trade: string; crewName: string }

export type PunchFixInput = { name: string; note: string; photoIds: number[] }

export type SharePunchItem = {
  id: number
  location: string
  description: string
  photoIds: number[]
  fixReport: PunchFixReport | null
  createdAt: string
  mark?: PunchMark
  recheck?: PunchRecheck
}

export type SharePunch = { trade: string; crewName: string; items: SharePunchItem[] }

export type LinkState = {
  kind: ShareKind
  targetId: number
  token?: string
  sentAt?: string | null
  sendUnknown?: boolean
  firstOpenedAt?: string | null
  lastOpenedAt?: string | null
  openCount: number
}

export type MeetingStatus = 'draft' | 'sent' | 'confirmed'

export type MeetingInput = {
  heldOn: string
  title: string
  attendees: string
  body: string
}

export type MeetingNote = MeetingInput & {
  id: number
  caseId: number
  status: MeetingStatus
  createdAt: string
  sentAt: string | null
  confirmedAt: string | null
  confirmedBy: string
  shareToken: string
  lastRemindedAt?: string
  remindCount?: number
}

export type DocumentCategory = 'drawing' | 'contract' | 'other'

export type CaseDocument = {
  id: number
  caseId: number
  groupId: number
  title: string
  category: DocumentCategory
  version: number
  contentType: string
  size: number
  note: string
  clientVisible: boolean
  createdAt: string
  latest: boolean
  approval?: DocumentApproval | null
  trades?: string[]
  needsCrewCheck?: boolean
  revisionTrades?: string[]
  previousApproval?: PreviousApproval | null
  preview?: string
  page?: number
  pages?: number
}

export type PreviousApproval = {
  version: number
  confirmedAt: string
  confirmedBy: string
  shareToken?: string
}

export type DocumentTradesInput = { trades: string[] }

export type DrawingViewInput = { name: string; documentId: number }

export type DrawingViewState = 'waiting' | 'unopened' | 'unlinked' | 'seen'

export type DrawingChange = { version: number; updatedAt: string; note: string }

export type DrawingVersionRef = { documentId: number; version: number; updatedAt: string; contentType: string; preview?: string }

export type CrewDrawingStatus = DrawingVersionRef & {
  groupId: number
  title: string
  assignmentId: number
  trade: string
  crewName: string
  startsOn: string
  state: DrawingViewState
  changes: DrawingChange[]
  seenVersion?: number
  seenBy?: string
  seenAt?: string
}

export type CrewDrawingView = {
  documentId: number
  groupId: number
  title: string
  version: number
  assignmentId?: number
  trade: string
  crewName: string
  at: string
  by: string
}

export type CaseDrawingViews = { crews: CrewDrawingStatus[]; views: CrewDrawingView[] }

export type UnseenDrawing = {
  groupId: number
  title: string
  version: number
  assignmentId: number
  trade: string
  crewName?: string
  startsOn: string
}

export type UnseenCrewChange = { assignmentId: number; trade: string; crewName?: string; startsOn: string; sections: ('standards' | 'note' | 'outlets' | 'lights' | 'doors' | 'aircons' | 'cabinets' | 'pins')[] }

export type BeforeAfter<T> = { before: T; after: T }

export type CrewContentChange = { standards?: BeforeAfter<string[]>; note?: BeforeAfter<string>; outlets?: BeforeAfter<CrewOutletLine[]>; cabinets?: BeforeAfter<CrewCabinetLine[]>; lights?: BeforeAfter<CrewLightLine[]>; doors?: BeforeAfter<CrewDoorLine[]>; aircons?: BeforeAfter<CrewAirconLine[]>; pins?: CrewPinChange[] }

export type ShareCrewContentUpdate = CrewContentChange & { seen: string; afterDone?: boolean }

export type ListWaiting = 'send' | 'revise' | 'confirm'

export type CrewDoneChange = CrewContentChange & { outletsWaiting?: ListWaiting; cabinetsWaiting?: ListWaiting; lightsWaiting?: ListWaiting; doorsWaiting?: ListWaiting; airconsWaiting?: ListWaiting }

export type ShareDrawingUpdate = DrawingVersionRef & { title: string; changes: DrawingChange[]; previous: DrawingVersionRef | null }

export type ShareDrawingView = { documentId: number; at: string; by: string }

export type DocumentApproval = {
  requestedAt: string
  confirmedAt: string | null
  confirmedBy: string
  signed: boolean
  shareToken?: string
  sentAt?: string
  lastRemindedAt?: string | null
  remindCount?: number
}

export type DrawingApprovalView = {
  document: CaseDocument
  latestVersion: number
  superseded: boolean
}

export type DrawingReviewAudience = 'client' | 'crew' | 'self'

export type DrawingReviewItem = {
  id: number
  todoId: number | null
  audience: DrawingReviewAudience
  kind: 'improve' | 'confirm'
  area: string
  title: string
  reason: string
}

export type DrawingReview = {
  documentId: number
  focus: string
  summary: string
  createdAt: string
  items: DrawingReviewItem[]
}

export type CaseDrawingReviews = { enabled: boolean; reviews: DrawingReview[] }

export type DrawingReviewInput = { focus: string }

export type DrawingReviewTodosInput = { itemIds: number[] }

export type DocumentUpload = {
  title: string
  category: DocumentCategory
  note: string
  groupId?: number
  clientVisible: boolean
  trades?: string[]
  revisionTrades?: string[]
  affectsCrews?: boolean
}

export type ShareKind = 'quote' | 'change_order' | 'payment' | 'progress' | 'acceptance' | 'selections' | 'document' | 'meeting' | 'crew' | 'settlement' | 'punch' | 'peer' | 'drawing_approval' | 'handover' | 'proposal' | 'design_agreement' | 'construction_contract' | 'estimate' | 'needs' | 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons' | 'crew_price' | 'crew_ask' | 'site_wall'

export type PeerCase = {
  case: Case
  quotes: Quote[]
  changeOrders: ChangeOrder[]
  payments: PaymentMilestone[]
  designFees: PaymentMilestone[]
  siteLogs: SiteLog[]
  selections: Selection[]
  expenses: Expense[]
  punchItems: PunchItem[]
  schedule: CrewAssignment[]
  documents: CaseDocument[]
  meetings: MeetingNote[]
  finishedMargin?: { cost: number; costsIncomplete: boolean }
}

export type ClientTodoKind = 'quote' | 'change_order' | 'payment' | 'design_fee' | 'advance' | 'selections' | 'meeting' | 'acceptance' | 'settlement' | 'drawing' | 'task' | 'client_item' | 'feedback' | 'handover' | 'proposal' | 'design_agreement' | 'construction_contract' | 'needs' | 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons' | 'item_sizes'

export type ShareTodosLeft = {
  todos: ClientTodo[]
  appointments?: ShareAppointment[] | null
  designDateChanges?: DesignDateChange[]
}

export type ClientTodo = {
  kind: ClientTodoKind
  id?: number
  title: string
  label?: string
  amount?: number
  dueOn?: string
  signFrom?: string
  stopsWork?: boolean
  toBuy?: boolean
  dueChangedFrom?: string
  overdue: boolean
  count?: number
  token?: string
  transferReported?: boolean
  reportedAmount?: number
  dismissedReport?: DismissedTransferReport
  decisions?: OpenDecision[]
  asked?: boolean
  revising?: boolean
}

export type CaseClientTodo = ClientTodo & {
  targetId: number
  since?: string
  waitingDays: number
  openedAt?: string
  lastRemindedAt?: string
  remindCount?: number
  extraDays?: number
  fixedCount?: number
  unsent?: boolean
  edited?: boolean
}

export type PriorEstimate = { total: EstimateRange; taxRate: number; token: string }

export type ShareView = {
  kind: ShareKind
  photoDimensions?: { photoId: number; lines: DimensionLine[] }[]
  fingerprint?: string
  progressToken?: string
  invoiceInfoEnabled?: boolean
  invoiceInfo?: InvoiceInfoInput | null
  peer?: PeerCase
  case: { name: string; address: string; clientName: string; startOn?: string; finishOn?: string; acceptedAt?: string; workCalendar?: WorkCalendar; sample?: boolean }
  stopNotices?: ShareStopNotice[]
  crewPrice?: CrewPriceSheet
  crewAsk?: VisitAskSheet
  siteWall?: ShareSiteWall
  quote?: Quote
  quoteBook?: QuoteBook
  changeOrder?: ChangeOrder
  payment?: PaymentMilestone
  installments?: ShareInstallments
  otherDue?: ShareOtherDue
  progress?: {
    siteLogs: SiteLog[]
    changeOrders: ChangeOrder[]
    payments: PaymentMilestone[]
    summary: CaseSummary
    upcoming: { trade: string; startsOn: string; endsOn: string }[]
    weekAhead?: { date: string; trades: string[]; offReason?: string; noisy?: boolean }[]
    schedule: { trade: string; startsOn: string; endsOn: string }[]
    designFees: PaymentMilestone[]
    selections: Selection[]
    finishChanges: FinishChange[]
    canRepair: boolean
    rooms?: string[]
    repairs: RepairRequest[]
    canRequest: boolean
    requests: ClientRequest[]
    documents: CaseDocument[]
    plans?: SharedPlan[]
    todos: ClientTodo[]
    doneTasks?: ClientDoneTask[]
    warranty: (Warranty & { months: number; items: (Warranty & { trade: string; months: number; note: string })[] }) | null
    careGuides?: CareGuide[]
    money: ShareMoney
    quote?: Quote | null
    appointments?: ShareAppointment[]
    stage?: ProgressStage | null
    clientItems?: ShareClientItem[]
    beforeAfter?: ShareBeforeAfterPair[]
    feedback?: ShareFeedback | null
    handoverSignedAt?: string | null
    acceptedAt?: string | null
    acceptedBy?: string
    proposals?: ShareAgreedProposal[]
    needs?: ShareConfirmedList
    outlets?: ShareConfirmedList
    cabinets?: ShareConfirmedList
    lights?: ShareConfirmedList
    doors?: ShareConfirmedList
    aircons?: ShareConfirmedList
    designAgreement?: ShareSignedDesignAgreement
    constructionContract?: ShareSignedDesignAgreement
    designSteps?: ShareDesignStep[]
    openDesignSteps?: ShareDesignStep[]
    designDateChanges?: DesignDateChange[]
    photo?: ClientPhoto
    title?: string
    words?: string
    shiftedOn?: string
    weekly?: WeeklyReport[]
    moveIn?: MoveInItem[]
    arrangements?: MoveInArrangement[]
  }
  handover?: Handover
  acceptance?: {
    items: PunchItem[]
    acceptedAt: string | null
    acceptedBy: string
    signed: boolean
    warrantyEndsOn?: string
    unfinished?: 'not_started' | 'working'
    cancelledAt?: string
    canReport?: boolean
    reports?: ShareDefectReport[]
    rooms?: string[]
  }
  selections?: Selection[]
  selectionTaxRate?: number
  quoteSigned?: boolean
  family?: FamilyOpinion[]
  document?: CaseDocument
  meeting?: MeetingNote
  proposal?: ShareProposal
  designAgreement?: ShareDesignAgreement
  constructionContract?: ShareConstructionContract
  estimate?: ShareEstimate
  priorEstimate?: PriorEstimate
  needs?: ClientNeeds
  outlets?: ClientOutlets
  cabinets?: ClientCabinets
  lights?: ClientLights
  doors?: ClientDoors
  aircons?: ClientAircons
  quoteRevision?: { latestVersion?: number; latestSigned?: boolean; latestToken?: string }
  separateDesignFee?: { version: number; total: number; credit?: number; unpaid?: number }
  questions?: ShareQuestions
  crew?: ShareCrew
  studio?: Studio
  logo?: StudioLogo
  color?: string
  contract?: { quoteTotal: number; otherApprovedChange: number }
  settlement?: SettlementRecord
  settlementTransfer?: SettlementTransfer
  heldRetention?: HeldRetention
  punch?: SharePunch
  drawingApproval?: DrawingApprovalView
}

export type ShareCrew = {
  leave?: ShareLeave
  takeOver?: ShareTakeOver
  trade: string
  crewName: string
  startsOn: string
  endsOn: string
  sundayWork?: boolean
  note: string
  siteRules: string
  workHours?: string
  workCalendar?: WorkCalendar
  confirmedAt: string | null
  confirmedBy: string
  confirmedByPhone?: boolean
  doneAt: string | null
  doneBy: string
  doneNote: string
  unfinished: CrewUnfinishedItem[]
  photoIds: number[]
  drawings: CaseDocument[]
  plans?: SharedPlan[]
  drawingUpdates?: ShareDrawingUpdate[]
  drawingViews?: ShareDrawingView[]
  reschedule: CrewRescheduleRequest | null
  dateChange?: CrewDates
  calledOffAt?: string
  arrivedAt?: string
  neighbors: CrewNeighbor[]
  work: CrewWork
  punchItems?: SharePunchItem[]
  requests?: ShareCrewRequest[]
  issues?: ShareCrewIssue[]
  materials?: ShareCrewMaterial[]
  selections?: ShareCrewSelection[]
  outlets?: ShareCrewOutlets
  cabinets?: ShareCrewCabinets
  lights?: ShareCrewLights
  doors?: ShareCrewDoors
  aircons?: ShareCrewAircons
  claims?: ShareCrewClaim[]
  statementLink?: string
  pay?: ShareCrewPay | null
  awaitsPay?: boolean
  labor?: ShareCrewLabor | null
  handoff?: CrewOwnHandoff | null
  previousHandoffs?: ShareCrewHandoff[]
  doneConfirmedAt?: string | null
  rework?: CrewRework | null
  photoItems?: ShareCrewPhotoItem[]
  removablePhotoIds?: number[]
  standards?: ShareCrewStandard[]
  contentUpdate?: ShareCrewContentUpdate
  coverHolds?: CoverHold[]
  workOrders?: ShareWorkOrder[]
}

export type CrewDates = { startsOn: string; endsOn: string }

export type CoverHold = { trade: string; names: string[] }

export type MissingPhotoItem = { id: number; name: string; answer?: string }

export type ShareCrewStandard = { text: string; new: boolean }

export type ShareCrewPhotoItem = {
  id: number
  name: string
  photoIds: number[]
  removableIds?: number[]
  answer?: string
  askedAgain?: boolean
}

export type ShareCrewMaterial = {
  item: string
  note: string
  expectedOn: string
  arrivedOn: string
  lateForCrew: boolean
}

export type ShareCrewSelection = {
  location: string
  item: string
  spec?: string
  note?: string
  photoIds: number[]
  waiting: boolean
  surfaces?: string[]
  priceUnsigned?: boolean
  changing?: boolean
}

export type CrewSelectionCount = { confirmed: number; waiting: number; unsigned?: number; changing?: number }

export type ShareCrewLabor = {
  dayRate: number
  claimed: number
  direct?: number
  days: ShareCrewLaborDay[]
  ack?: CrewPayAck | null
  recorded?: number
  paid?: number
}

export type ShareCrewLaborDay = { workOn: string; workers: number; note: string }

export type ShareCrewPay = {
  agreed: number
  claimed: number
  direct?: number
  ack?: CrewPayAck | null
  recorded?: number
  paid?: number
  stages?: CrewPayStage[]
  splitUnknown?: boolean
  caseAccepted?: boolean
}

export type CrewWork = {
  hasConfirmedQuote: boolean
  items: CrewWorkItem[]
}

export type CrewWorkItem = {
  key: string
  name: string
  space?: string
  brandModel: string
  unit: string
  quantityMilli: number
  note: string
  changeOrderNumber: number
  changeOrderTitle: string
  changeOrderReason: string
  approvedOn: string
  extraPay?: CrewWorkPay
}

export type CrewWorkPay = 'open' | 'none'

export type CrewMessageItem = Pick<CrewWorkItem, 'name' | 'unit' | 'quantityMilli' | 'extraPay'>

export type AddedWork = {
  trade: string
  changeOrders: number[]
}

export type CrewNeighbor = {
  trade: string
  startsOn: string
  endsOn: string
  status: 'done' | 'rework' | 'confirmed' | 'pending'
  previous: boolean
  sundayWork?: boolean
}

export type CrewDoneInput = {
  name: string
  note: string
  photoIds: number[]
  unfinishedItemKeys?: string[]
  handoffNote?: string
  handoffPhotoIds?: number[]
  photosMissingReason?: string
}

export type CrewLeftoverInput = {
  name: string
  note: string
  photoIds: number[]
  itemKeys: string[]
}

export type CrewUnfinishedResolveInput = {
  itemKeys: string[]
}

export type CrewUnfinishedItem = {
  key: string
  name: string
  space?: string
  changeOrderNumber: number
}

export type CrewRescheduleInput = {
  name: string
  startsOn: string
  endsOn: string
  reason: string
}

export type CrewRescheduleRequest = {
  requestedAt: string
  by: string
  startsOn: string
  endsOn: string
  reason: string
  pickedStartsOn?: string
}

export type Studio = {
  name: string
  phone: string
  lineId: string
  taxId: string
  address: string
  bankName: string
  bankAccount: string
  accountName: string
  targetMarginPercent: number
  issuesInvoices?: boolean
  quoteValidDays?: number
  color?: string
  messageStyle?: MessageStyle
}

export type MessageWords = { own: boolean; opening: string; closing: string }

export type MessageVoice = { hello: string; title: string; you: string; opening: string; closing: string }

export type MessageStyle = {
  client: MessageVoice
  crew: MessageVoice
  kinds: Record<'quote' | 'changeOrder' | 'selection' | 'payment' | 'paymentReminder' | 'waiting' | 'visit' | 'visitChange', MessageWords>
}

export type StudioLogo = { version: string; width: number; height: number }

export type ChangeCandidate = { title: string; reason: string }

export type DayDigest = {
  progress: string[]
  issues: string[]
  decisions: string[]
  todos: string[]
  changeCandidates: ChangeCandidate[]
  logText: string
}

export type LineDigest = {
  id: number
  caseId: number
  digestDate: string
  status: 'draft' | 'saved'
  source: 'ai' | 'plain'
  messageCount: number
  content: DayDigest
  siteLogId: number | null
  createdAt: string
  updatedAt: string
}

export type LineDay = {
  date: string
  messageCount: number
  hasNewMessages: boolean
  digestFailed?: boolean
  digest: LineDigest | null
}

export type LineMessage = { chatName: string; time: string; sender: string; body: string }

export type LineImportResult = {
  chatName: string
  parsed: number
  imported: number
  duplicates: number
  dates: string[]
}

export type QuoteSource = {
  quoteId: number
  caseId: number
  caseName: string
  areaPing: number
  version: number
  status: QuoteStatus
  total: number
  itemCount: number
  createdAt: string
  approvedChangeOrders: number
  finalTotal: number
  finalItemCount: number
  houseType: IntakeHouseType
  rank: number
}

export type PastQuoteItem = LineItem & { oldUnitPrice?: number; loweredPrice?: number; oneSpace?: boolean; fromChange?: boolean }

export type PastQuote = {
  areaPing: number
  quotedAt: string
  items: PastQuoteItem[]
}

export type CrewAssignmentInput = {
  trade: string
  crewName: string
  crewPhone: string
  startsOn: string
  endsOn: string
  note: string
  agreedPay: number | null
  dayRate?: number | null
  sundayWork: boolean
  photoList?: string[]
  standards?: string[]
  sameCrew?: boolean
  extras?: CrewExtraInPay[]
  answersReschedule?: CrewDates
}

export type CrewExtraInPay = { issueId: number; included: boolean }

export type CrewExtraAsk = CrewExtraInPay & { description: string; amount: number; state: 'pending' | 'approved' }

export type WorkStandardListInput = {
  trade: string
  lines: string[]
}

export type WorkStandardList = WorkStandardListInput

export type PhotoListInput = {
  trade: string
  names: string[]
}

export type PhotoList = PhotoListInput

export type CrewPhotoItem = ShareCrewPhotoItem & { waived: boolean }

export type CrewPhotoItemPhotosInput = {
  photoIds: number[]
}

export type ConstructionFinishedInput = {
  finished: boolean
}

export type NoVisitNeededInput = {
  trade: string
}

export type CrewPhotoItemWaivedInput = {
  waived: boolean
}

export type ConcealedPhotoGroup = {
  source: 'crew' | 'site_log'
  id: number
  trade: string
  crewName: string
  name: string
  takenOn: string
  photoIds: number[]
}

export type Crew = {
  name: string
  trade: string
  phone: string
  lastSeen: string
}

export type CrewContactInput = {
  name: string
  trades: string[]
  phone: string
  lineId: string
  note: string
  aliases: string[]
}

export type CrewAliasInput = {
  alias: string
}

export type CrewPayeeSuggestion = {
  payee: string
  count: number
  trades: string[]
}

export type CrewImportResult = {
  imported: number
  payeeCandidates: CrewPayeeSuggestion[]
}

export type CrewContact = CrewContactInput & {
  id: number
  lastWorkedOn: string
  caseCount: number
  insurance?: CrewInsurance
  track?: CrewTrack
}

export type CrewContactAssignment = {
  id: number
  caseId: number
  caseName: string
  trade: string
  startsOn: string
  endsOn: string
  doneAt: string | null
  archived: boolean
  confirmed: boolean
}

export type CrewCasePayment = {
  caseId: number
  caseName: string
  paid: number
  unpaid: number
}

export type CrewContactDetail = {
  contact: CrewContact
  assignments: CrewContactAssignment[]
  payments: CrewCasePayment[]
  paidTotal: number
  unpaidTotal: number
  recentPaid: Payable[]
  claims: CrewContactClaim[]
  lastPays: CrewLastPay[]
  workPhotos: CrewWorkPhoto[]
  record: CrewRecord
  payeeSuggestions: CrewPayeeSuggestion[]
  statementToken: string
  statementOpens: CrewStatementOpens
  latestStatementReply: CrewStatementReply | null
  scheduleToken: string
  scheduleLastOpenedAt: string | null
  bankAccount?: CrewBankAccount | null
  phoneAgreements?: PlacedPhoneAgreement[]
}

export type CrewAssignment = CrewAssignmentInput & {
  extraAsks?: CrewExtraAsk[]
  takeOver?: CrewTakeOver
  leaves?: VisitLeave[]
  phoneAgreements?: PhoneAgreement[]
  id: number
  caseId: number
  caseName: string
  caseAddress: string
  siteRules: string
  confirmedAt: string | null
  confirmedBy: string
  confirmedByPhone?: boolean
  arrivedAt?: string
  doneAt: string | null
  doneBy: string
  doneNote: string
  unfinished: CrewUnfinishedItem[]
  photoIds: number[]
  reschedule: CrewRescheduleRequest | null
  dateChange?: CrewDates
  datesSeenAt?: string | null
  contentChange?: CrewContentChange
  contentSeenAt?: string
  doneChange?: CrewDoneChange
  claimedPay: number
  chargedPay?: number
  directPay?: number
  payAck?: CrewPayAck | null
  laborDays?: CrewLaborDay[]
  workHours?: string
  offDays?: OffDay[]
  coveredDays?: OffDay[]
  handoff?: CrewHandoff | null
  doneConfirmedAt?: string | null
  rework?: CrewRework | null
  openPunchItems?: number
  photoItems?: CrewPhotoItem[]
  coverHolds?: CoverHold[]
  photosMissingReason?: string
  workOrders?: CrewWorkOrder[]
  workOrderExtras?: WorkOrderLine[]
  draftKey?: string
}

export type CrewLaborDay = ShareCrewLaborDay & { reportedBy: string; reportedAt: string; correctedAt: string | null; leave?: SiteLeave & { lines: string[] } }

export type NextTradeNotice = {
  assignmentId: number
  trade: string
  crewName: string
  startsOn: string
  doneTrade: string
  doneOn: string
  doneAssignmentId?: number
  doneCrewName?: string
  photosMissing?: MissingPhotoItem[]
  coverHolds?: CoverHold[]
}

export type CaseCrewAssignment = ScheduledCrew & {
  nextTrade: NextTradeNotice | null
  drawingUpdates?: CrewDrawingStatus[]
}

export type ActivityKind = 'quote_confirmed' | 'change_order_approved' | 'change_order_rejected' | 'case_accepted' | 'selections_confirmed' | 'selections_rejected' | 'selections_kept' | 'repair_reported' | 'defect_reported' | 'meeting_confirmed' | 'crew_done' | 'crew_leftover_done' | 'crew_reschedule' | 'client_request' | 'transfer_reported' | 'crew_statement_reply' | 'punch_fix_reported' | 'crew_request' | 'crew_issue' | 'appointment_ok' | 'appointment_reschedule' | 'crew_claim' | 'crew_claim_withdrawn' | 'intake_submitted' | 'client_todo_done' | 'crew_pay_ack' | 'crew_labor_day' | 'handover_signed' | 'settlement_signed' | 'crew_insurance' | 'crew_rework_done' | 'proposal_replied' | 'design_agreement_signed' | 'construction_contract_signed' | 'selection_taken_back' | 'needs_confirmed' | 'outlets_confirmed' | 'cabinets_confirmed' | 'lights_confirmed' | 'doors_confirmed' | 'aircons_confirmed' | 'needs_change_asked' | 'outlets_change_asked' | 'cabinets_change_asked' | 'lights_change_asked' | 'doors_change_asked' | 'aircons_change_asked' | 'proposal_change_asked' | 'item_sizes_filled' | 'visit_answered' | 'selection_opinions' | 'proposal_opinions'

export type Activity = {
  kind: ActivityKind
  caseId: number
  caseName: string
  title: string
  by: string
  at: string
  detail: string
  nextTrade: NextTradeNotice | null
  crewContactId?: number
  intakeId?: number
  assignmentId?: number
  appointment?: Appointment
  photoCount?: number
  clientName?: string
  handled?: boolean
  archived?: boolean
}

export type ArchivedReply = { caseId: number; caseName: string; since: string; transfers?: number; milestoneId?: number; repairs?: number; defects?: number; requests?: number; requestKind?: string }

export type Receivable = {
  milestoneId: number
  caseId: number
  caseName: string
  caseArchived?: boolean
  name: string
  amount: number
  paidAmount?: number
  requestedAt: string
  daysOutstanding: number
  status: PaymentStatus
  kind?: MilestoneKind
  clientName?: string
  dueOn: string
  daysOverdue?: number
  transferReported?: boolean
  reportedAmount?: number
  lastRemindedAt?: string | null
  remindCount?: number
  shareToken?: string
  lastOpenedAt?: string | null
}

export type RetentionReceivable = {
  milestoneId: number
  caseId: number
  caseName: string
  name: string
  amount: number
  retentionMonths: number
  dueOn: string
  clientName?: string
}

export type Collection = {
  paymentId?: number
  milestoneId: number
  refundId?: number
  caseId: number
  caseName: string
  name: string
  paidAmount: number
  paidAt: string
  kind?: MilestoneKind
  method?: PaymentMethod
}

export type AdvanceDue = { caseId: number; caseName: string; count: number; amount: number }

export type Payable = { expenseId: number; caseId: number; caseName: string; payee: string; trade: string; amount: number; spentOn: string; paidOn: string; note: string; expectedPayOn?: string; claimRecordedOn?: string; dueOn?: string; laborReceipt?: LaborReceiptMark; mayWithhold?: boolean; sameDay?: SameDayPayments; caseArchived?: boolean; person?: PayablePerson }

export type CaseMargin = { caseId: number; caseName: string; contractTotal: number; contractTax?: number; expenseTotal: number; estimatedCost: number; expectedCost: number; unknownTrades: number; completed: boolean; atMost?: boolean; materialTrades?: string[]; missingCostItems?: number; finishedCost?: number; unrecordedTrades?: string[] }

export type ProfitLevel = '' | 'below_target' | 'loss'

export type ProfitDrop = { level: Exclude<ProfitLevel, ''>; profit: number; revenue: number; targetPercent: number; atMost?: boolean }

export type TradeProfit = {
  trade: string
  quoted: number
  estimatedCost: number
  missingCost: number
  spent: number
  pendingClaims: number
  agreedLeft: number
  otherPayees: number
  openOrders: number
  cost: number
  over: number
  below: number
  unknown: boolean
  materialsExcluded?: boolean
  materialsMissing?: boolean
}

export type CaseProfit = {
  completed: boolean
  revenue: number
  changeRevenue: number
  cost: number
  profit: number
  changeProfit: number
  unknownTrades: string[]
  atMost: boolean
  uncostedDeductions: number
  signing: { revenue: number; cost: number; profit: number; missingCost: number } | null
  trades: TradeProfit[]
  designFeeTotal: number
  targetPercent: number
  level: ProfitLevel
  seenLevel: ProfitLevel
  finishedCost?: number
  unrecordedTrades?: string[]
}

export type MonthMoney = { month: string; received: number; spent: number }

export type ReceivablesOverview = {
  month: string
  months: MonthMoney[]
  collectedThisMonth: number
  collectedLastMonth: number
  outstanding: number
  overdue: number
  unbilled: number
  spentThisMonth: number
  spentLastMonth: number
  margins: CaseMargin[]
  payables: Payable[]
  receivables: Receivable[]
  retentionDue: RetentionReceivable[]
  collections: Collection[]
  collectedByMethod?: MethodTotal[]
  recentlyPaid: Payable[]
  unbilledAdvances?: AdvanceDue[]
  billingReady?: BillingReadyMilestone[]
  depositsOutstanding?: number
  deposits?: DepositDue[]
  unbilledCases?: UnbilledCase[]
  payoutsLeft?: number
  pendingClaims?: PendingCrewClaim[]
}

export type UnbilledCase = { caseId: number; caseName: string; amount: number }

export type BillingReadyMilestone = {
  milestoneId: number
  caseId: number
  caseName: string
  clientName: string
  name: string
  amount: number
  metOn: string
  triggerKind: TradeTriggerKind | 'accepted' | 'quote_confirmed' | 'agreement_signed'
  trade?: string
}

export type SelectionTradeInput = { trade: string }

export type SelectionInput = {
  location: string
  item: string
  spec: string
  note: string
  trade: string
  photoIds: number[]
  priceDelta?: number | null
  quantityMilli?: number
  unit?: string
}

export type SelectionDeadline = { decideBy?: string; leadDays?: number }

export type NewSelectionInput = SelectionInput & SelectionDeadline & { clientItemId?: number }

export type SelectionReplyInput = { selectionId: number; none: boolean; comment: string }

export type SelectionAnswers = { choices: number[]; replies: SelectionReplyInput[]; seen: string[] }

export type SelectionTakeBackInput = { name: string }

export type SelectionTakeBack = {
  id: number
  caseId: number
  selectionId: number | null
  location: string
  item: string
  answer: 'confirmed' | 'rejected' | 'declined'
  spec: string
  note: string
  priceDelta: number | null
  clientComment: string
  answeredAt: string
  answeredBy: string
  takenBackAt: string
  takenBackBy: string
  changeOrderId?: number | null
  changeOrderNumber?: number
}

export type SelectionChangeOrderInput = { selectionIds: number[] }

export type SelectionPriceSettledInput = { selectionIds: number[]; settled: boolean }

export type Selection = SelectionInput & {
  id: number
  caseId: number
  status: 'draft' | 'confirmed' | 'declined' | 'rejected'
  confirmedAt: string | null
  confirmedBy: string
  createdAt: string
  clientComment?: string
  rejectedAt?: string | null
  rejectedBy?: string
  changeOrderId?: number
  changeOrderNumber?: number
  changeOrderStatus?: ChangeOrder['status']
  priceSettled?: boolean
  priceCovered?: number
  fingerprint?: string
  takeBackUntil?: string
  takeBackBlocked?: 'change_order' | 'arranged' | 'expired'
  decision?: SelectionDecision
  leadDays?: number
  inPersonAt?: string
  inPersonUndo?: boolean
  quoted?: SelectionQuoted
  leftQuote?: boolean
  unasked?: boolean
  clientBuys?: boolean
  furnishing?: boolean
  seenAtShop?: SelectionSeen
}

export type SelectionQuoted = { quoteId: number; version: number; signed?: boolean; delta: number; line: string; ownLine?: boolean }

export type SelectionDecision = {
  by: string
  changedFrom?: string
  source?: 'rule' | 'designer' | 'cleared'
  ruleDay?: string
  trade?: string
  crewStartsOn?: string
  crewSupplied?: boolean
  placement?: PlacementKind
}

export type OpenDecision = Pick<Selection, 'location' | 'item'> & Pick<SelectionDecision, 'by' | 'changedFrom'>

export type SelectionDecideByInput = { decideBy: string | null; leadDays?: number }

export type ExpenseInput = {
  spentOn: string
  payee: string
  trade: string
  amount: number
  note: string
  paid: boolean
  paidOn: string
  photoIds: number[]
  reimbursable: boolean
  expectedPayOn: string
  invoiceNo: string
}

export type Expense = ExpenseInput & {
  id: number
  caseId: number
  advanceId: number | null
  createdAt: string
  laborReceipt?: LaborReceiptMark
  mayWithhold?: boolean
  sameDay?: SameDayPayments
}

export type TodoInput = {
  title: string
  dueOn: string
  forClient: boolean
}

export type TodoBulkInput = {
  titles: string[]
  dueOn: string
  dueDates: string[]
  forClient: boolean
}

export type TodoBulkResult = {
  added: Todo[]
  skipped: number
}

export type TodoDueAnchor = '' | 'start' | 'finish'

export type TodoDueOffset = { anchor: TodoDueAnchor; daysBefore: number }

export type TodoTemplateItemInput = TodoDueOffset & { title: string }

export type TodoTemplateInput = {
  name: string
  forClient: boolean
  items: TodoTemplateItemInput[]
}

export type TodoTemplate = TodoTemplateInput

export type Todo = TodoInput & {
  id: number
  caseId: number
  caseName: string
  doneAt: string | null
  createdAt: string
  clientDoneBy: string
  clientReply: string
  clientPhotoIds: number[]
  designerAckAt: string | null
  designerAckNote: string
}

export type AutoBackupHealth = 'ok' | 'stale' | 'failing'

export type AutoBackupFailure = { at: string; error: string }

export type BackupStatus = {
  lastExportAt: string | null
  lastAutoBackupAt: string | null
  due: boolean
  autoBackupHealth: AutoBackupHealth
  autoBackupDaysWithoutSuccess: number | null
  lastAutoBackupFailure: AutoBackupFailure | null
}

export type FinishChange = { id: number; caseId: number; fromOn: string; toOn: string; reason: string; changedAt: string }

export type SiteLogPhraseInput = {
  trade: string
  phrase: string
}

export type SiteLogPhrase = SiteLogPhraseInput & {
  id: number
}

export type ReportCollection = {
  paymentId?: number
  milestoneId: number
  refundId?: number
  caseId: number
  caseName: string
  clientName: string
  name: string
  paidOn: string
  paidAmount: number
  receiptNo: string
  advance?: boolean
  method?: PaymentMethod
  accountLast5?: string
  invoiceNotNeeded?: boolean
}

export type ReportExpense = {
  expenseId: number
  caseId: number
  caseName: string
  spentOn: string
  paidOn: string
  payee: string
  trade: string
  amount: number
  paid: boolean
  advance?: boolean
}

export type ReportPayeeTotal = { payee: string; trade: string; amount: number; count: number }

export type ReportCaseCash = { caseId: number; caseName: string; received: number; spent: number; net: number }

export type MonthlyReport = {
  month: string
  from: string
  to: string
  asOf: string
  studio: Studio
  received: number
  spent: number
  net: number
  unpaid: number
  outstanding: number
  overdue: number
  retentionDue: number
  advanceIn?: number
  advanceOut?: number
  collections: ReportCollection[]
  expenses: ReportExpense[]
  unpaidExpenses: ReportExpense[]
  payees: ReportPayeeTotal[]
  cases: ReportCaseCash[]
  receivables: Receivable[]
  retention: RetentionReceivable[]
  receivedByMethod?: MethodTotal[]
  depositsPaid?: number
  depositsRefunded?: number
  depositMoves?: DepositMove[]
  uninvoicedCount?: number
  uninvoicedTotal?: number
  acceptedCases?: ReportAcceptedCase[]
  refunded?: number
  studioCosts?: StudioCostPayment[]
  studioCostTotal?: number
  afterStudioCosts?: number
}

export type WarrantyItemInput = {
  trade: string
  months: number
  note: string
}

export type WarrantyItem = WarrantyItemInput & {
  warranty: Warranty | null
}

export type CalendarFeed = {
  token: string
}

export type ClientErrorKind = 'error' | 'rejection' | 'render'

export type ClientErrorInput = {
  kind: ClientErrorKind
  message: string
  stack: string
  url: string
}

export type ClientRequestStatus = 'received' | 'converted' | 'declined'

export type ClientRequestInput = {
  location: string
  description: string
  name: string
  photoIds: number[]
  selectionId?: number
}

export type ClientRequestReplyInput = {
  reply: string
}

export type ClientRequest = {
  id: number
  caseId: number
  location: string
  description: string
  requester: string
  status: ClientRequestStatus
  reply: string
  changeOrderId: number | null
  createdAt: string
  resolvedAt: string | null
  photoIds: number[]
  sourceKind?: 'quote' | 'settlement' | 'design_agreement' | 'construction_contract' | 'selections' | 'drawing_approval' | 'meeting' | 'needs' | 'outlets' | 'lights' | 'cabinets' | 'doors' | 'aircons'
  sourceId?: number
  sourceToken?: string
}

export type ShareQuestions = { canAsk: boolean; items: ClientRequest[] }

export type SettlementPayment = {
  name: string
  amount: number
  paidAmount: number
  paidOn: string
  receiptNo: string
  retentionMonths: number
  waivedAmount?: number
}

export type Settlement = {
  quote: { version: number; subtotal: number; discount: number; designCredit?: number; tax?: number; total: number }
  changes: { number: number; title: string; total: number; decidedOn: string }[]
  addedTotal: number
  deductedTotal: number
  contractTotal: number
  payments: SettlementPayment[]
  paidTotal: number
  waivedTotal?: number
  balance: number
  retention: SettlementPayment[]
  retentionHeld: number
  dueNow: number
  designFees: SettlementPayment[]
  designFeeTotal: number
  designPaidTotal: number
  designBalance: number
  advances?: AdvanceItem[]
  advancePayments?: SettlementPayment[]
  advanceTotal?: number
  advancePaidTotal?: number
  advanceBalance?: number
}

export type SettlementReceived = { name: string; amount: number; paidOn: string; receiptNo?: string }

export type SettlementPaid = {
  payments: SettlementReceived[]
  total: number
  due: number
  retentionHeld?: number
  designDue?: number
  advanceDue?: number
}

export type HeldRetention = { amount: number; months: number; dueOn?: string }

export type SettlementRecord = {
  id: number
  caseId: number
  version: number
  settlement: Settlement
  issuedAt: string
  confirmedAt: string | null
  confirmedBy: string
  signed: boolean
  superseded: boolean
  changed: boolean
  shareToken: string
  lastRemindedAt?: string
  remindCount?: number
  refunds?: ClientRefund[]
  refundedTotal?: number
  paid?: SettlementPaid
}

export type SettlementOverview = {
  ready: boolean
  current: Settlement
  latest: SettlementRecord | null
  refunds?: ClientRefund[]
  deletedRefunds?: DeletedClientRefund[]
  refundedTotal?: number
  refundable?: number
  invoiceNumbers?: string[]
  uncovered?: number
}

export type ClientRefundMethod = 'transfer' | 'cash' | 'other'

export type ClientRefundInput = {
  refundedOn: string
  amount: number
  method: ClientRefundMethod
  note: string
  accountLast5?: string
}

export type ClientRefundDeleteInput = {
  reason: string
}

export type ClientRefundInvoiceInput = {
  creditNoteNo: string
  originalInvoiceNo: string
}

export type ClientRefund = ClientRefundInput & {
  id: number
  caseId: number
  createdAt: string
  creditNoteNo?: string
  originalInvoiceNo?: string
}

export type DeletedClientRefund = {
  id: number
  refundId: number
  refundedOn: string
  amount: number
  method: ClientRefundMethod
  note: string
  accountLast5?: string
  reason: string
  deletedAt: string
  creditNoteNo?: string
  originalInvoiceNo?: string
}

export type OpenOverpayment = { caseId: number; caseName: string; amount: number; archived?: boolean }

export type OpenOverpayments = { total: number; items: OpenOverpayment[] }

export type YearEndRefund = { refundId: number; caseId: number; caseName: string; refundedOn: string; method: ClientRefundMethod; amount: number }

export type SearchKind = 'case' | 'site_log' | 'change_order' | 'todo' | 'meeting' | 'agenda' | 'client_request' | 'punch' | 'repair' | 'crew' | 'quote_item' | 'selection' | 'expense' | 'deposit' | 'crew_request' | 'crew_issue' | 'appointment' | 'measurement' | 'proposal' | 'material' | 'design_agreement' | 'construction_contract' | 'need' | 'outlet' | 'cabinet' | 'light' | 'door' | 'aircon' | 'surface' | 'phone_agreement'

export type SearchHit = {
  id: number
  caseId: number
  caseName: string
  archived: boolean
  finished?: boolean
  phone?: string
  title: string
  snippet: string
  date: string
  parentId: number
  version: number
  status: string
  amount: number
}

export type SearchGroup = {
  kind: SearchKind
  hits: SearchHit[]
  more: boolean
}

export type SearchResults = {
  terms: string[]
  synonyms: string[]
  groups: SearchGroup[]
}

export type CashFlowKind =
  | 'receivable'
  | 'retention'
  | 'milestone'
  | 'billing_ready'
  | 'payable'
  | 'crew_claim'
  | 'crew_agreed'
  | 'crew'
  | 'material'
  | 'deposit'
  | 'client_refund'
  | 'studio_cost'
  | 'advance'
  | 'archived_case'

export type CashFlowItem = {
  on: string
  originalOn: string
  direction: 'in' | 'out'
  kind: CashFlowKind
  estimated: boolean
  overdue: boolean
  caseId: number
  caseName: string
  label: string
  amount: number
  expectedPay?: boolean
  milestoneId?: number
  longOverdueDays?: number
  studioCostId?: number
  payAt?: CrewPayMoment
  paymentNote?: string
}

export type NotIncludedReason = 'after_window' | 'no_date' | 'not_billed' | 'not_accepted' | 'no_warranty_months' | 'archived'

export type NotIncludedAmount = {
  direction: 'in' | 'out'
  kind: CashFlowKind
  reason: NotIncludedReason
  on?: string
  caseId: number
  caseName: string
  label: string
  amount: number
  milestoneId?: number
  studioCostId?: number
}

export type UndatedReason = 'not_scheduled' | 'visits_over' | 'no_arrival_day'

export type UndatedOutgoing = {
  caseId: number
  caseName: string
  trade: string
  amount: number
  reason: UndatedReason
}

export type MissingCost = {
  caseId: number
  caseName: string
  trade: string
  materialsOnly: boolean
}

export type CashFlowTotals = {
  confirmedIn: number
  estimatedIn: number
  confirmedOut: number
  estimatedOut: number
}

export type CashFlowWeek = CashFlowTotals & {
  start: string
  end: string
  items: CashFlowItem[]
}

export type CashFlow = CashFlowTotals & {
  today: string
  until: string
  days: number
  weeks: CashFlowWeek[]
  notIncluded: NotIncludedAmount[]
  undatedOut: UndatedOutgoing[]
  missingCosts: MissingCost[]
  balance: CashBalance | null
  studioCostCount?: number
  studioCostMonthly?: number
}

export type ShareMoneyLine = {
  name: string
  label?: string
  amount: number
  status: PaymentStatus
  dueOn?: string
  dueChangedFrom?: string
  paidOn?: string
  paidAmount?: number
  waivedAmount?: number
  receiptNo?: string
  retention?: boolean
  retentionDueOn?: string
  retentionDue?: boolean
  token?: string
  transferReported?: boolean
  reportedAmount?: number
  dismissedReport?: DismissedTransferReport
  expected?: ShareMoneyExpected
  changeOrders?: ShareMoneyChange[]
}

export type ShareMoneyChange = {
  number: number
  amount: number
}

export type ShareMoneyExpected = {
  after?: TradeTriggerKind | 'accepted' | 'quote_confirmed' | 'agreement_signed'
  trade?: string
  soon?: boolean
  on?: string
}

export type ShareMoneySection = {
  lines: ShareMoneyLine[]
  total: number
  paid: number
  remaining: number
}

export type ShareMoney = {
  contractReady: boolean
  construction: ShareMoneySection
  designCredit?: number
  retentionHeld: number
  designFees: ShareMoneySection
  advances: ShareMoneySection
  paidTotal: number
  remainingTotal: number
  refunds?: ShareMoneyRefund[]
  refundedTotal?: number
}

export type ShareMoneyRefund = Pick<ClientRefund, 'refundedOn' | 'amount' | 'method' | 'accountLast5'>

export type QuoteBundleInput = {
  name: string
  items: LineItem[]
}

export type QuoteBundleNameInput = {
  name: string
}

export type QuoteBundle = {
  id: number
  name: string
  items: LineItem[]
  total: number
  updatedAt: string
}

export type QuoteBundleItems = {
  items: LineItem[]
  refreshed: number
}

export type CareGuideInput = {
  trade: string
  tips: string[]
}

export type CareGuide = CareGuideInput

export type CrewStatementEntry = {
  spentOn: string
  trade: string
  note: string
  amount: number
  paid: boolean
  paidOn: string
  claimedOn: string
  expectedPayOn: string
  dueOn?: string
}

export type CrewStatementCase = {
  caseName: string
  entries: CrewStatementEntry[]
  paid: number
  unpaid: number
}

export type CrewStatementShare = {
  kind: 'crew_statement'
  studio?: Studio
  statement: {
    crewName: string
    cases: CrewStatementCase[]
    paidTotal: number
    unpaidTotal: number
    claims: CrewStatementClaim[]
    fingerprint?: string
  }
  latestReply: CrewStatementReply | null
}

export type CrewScheduleVisit = {
  id: number
  trade: string
  caseName: string
  address: string
  startsOn: string
  endsOn: string
  confirmed: boolean
  rescheduling: boolean
  dateChange?: CrewDates
  calledOff?: boolean
  crewToken: string
  labor?: CrewScheduleLabor
  workHours?: string
  offDays?: OffDay[]
  fingerprint?: string
  needs?: CrewNeed[]
}

export type CrewNeed = {
  kind: 'rework' | 'leftover' | 'punch' | 'photos' | 'content' | 'returned' | 'claim'
  count?: number
  sections?: (UnseenCrewChange['sections'][number] | 'drawings')[]
}

export type CrewFinishedVisit = { id: number; trade: string; caseName: string; doneOn: string; crewToken: string; needs?: CrewNeed[] }

export type CrewUnreportedVisit = { id: number; trade: string; caseName: string; startsOn: string; endsOn: string; rescheduling: boolean; crewToken: string }

export type CrewScheduleLabor = { todayWorkers: number; designerSet: boolean; leave?: ShareLeave }

export type CrewScheduleShare = {
  kind: 'crew_schedule'
  studio?: Studio
  stopNotices?: ShareStopNotice[]
  schedule: {
    crewName: string
    visits: CrewScheduleVisit[]
    unreported?: CrewUnreportedVisit[]
    finished?: CrewFinishedVisit[]
    insurance?: CrewInsuranceInput
  }
}

export type CrewStatementReplyStatus = 'ok' | 'question'

export type CrewStatementReplyInput = {
  status: CrewStatementReplyStatus
  note: string
  name: string
  seen: string[]
}

export type CrewStatementReply = {
  status: CrewStatementReplyStatus
  note: string
  by: string
  repliedAt: string
  paidTotal: number
  unpaidTotal: number
}

export type CrewStatementOpens = {
  firstOpenedAt: string | null
  lastOpenedAt: string | null
  openCount: number
}

export type MarkExpensesPaidInput = { ids: number[]; paidOn: string }

export type DepositInput = { payee: string; amount: number; paidOn: string; expectedRefundOn: string; note: string }

export type DepositRefundInput = { refundedOn: string; refundedAmount: number }

export type Deposit = DepositInput & {
  id: number
  caseId: number
  refundedOn: string
  refundedAmount: number
  overdue: boolean
  expenseId: number | null
  createdAt: string
}

export type DepositDue = {
  depositId: number
  caseId: number
  caseName: string
  payee: string
  amount: number
  paidOn: string
  expectedRefundOn: string
  overdue: boolean
}

export type DepositMove = {
  depositId: number
  caseId: number
  caseName: string
  payee: string
  on: string
  amount: number
  refund: boolean
  withheld: number
  note: string
}
export type AppointmentInput = {
  startsOn: string
  startsAt: string
  title: string
  place: string
  note: string
  agreed: boolean
}

export type AppointmentReplyStatus = 'ok' | 'reschedule'

export type AppointmentReplyInput = {
  name: string
  status: AppointmentReplyStatus
  startsOn: string
  startsAt: string
  message: string
  seen: string[]
}

export type AppointmentReply = {
  status: AppointmentReplyStatus
  by: string
  at: string
  startsOn: string
  startsAt: string
  message: string
}

export type AppointmentWish = Pick<AppointmentReply, 'startsOn' | 'startsAt'>

export type ShareAppointment = AppointmentInput & {
  id: number
  daysAway?: DayRange[]
  fingerprint?: string
  moving?: boolean
  reply: AppointmentReply | null
}

export type Appointment = AppointmentInput & {
  id: number
  caseId: number
  caseName: string
  intakeId?: number
  prospect?: boolean
  moving?: boolean
  reply: AppointmentReply | null
  sentAt?: string | null
  sendUnknown?: boolean
  seenAt?: string | null
  createdAt: string
}

export type CaseAppointments = { appointments: Appointment[]; progressToken: string }
export type CrewRequestStatus = 'open' | 'handled'

export type ShareCrewRequest = {
  id: number
  item: string
  quantity: string
  neededOn: string
  requester: string
  status: CrewRequestStatus
  reply: string
  createdAt: string
  handledAt: string | null
  photoIds: number[]
}

export type CrewRequest = ShareCrewRequest & {
  caseId: number
  crewAssignmentId: number
  trade: string
  crewName: string
  lineSentAt?: string | null
}

export type CrewRequestInput = {
  name: string
  item: string
  quantity: string
  neededOn: string
  photoIds: number[]
}

export type CrewRequestHandleInput = {
  reply: string
}

export type CrewIssueProgress = 'waiting' | 'replied' | 'arranging' | 'dismissed' | 'preparing' | 'client_pending' | 'client_approved' | 'client_rejected' | 'fixing' | 'fix_reported' | 'fixed'

export type CrewIssuePay = 'open' | 'agreed' | 'by_day'

export type ShareCrewIssue = {
  id: number
  description: string
  waiting: boolean
  reporter: string
  progress: CrewIssueProgress
  reply: string
  createdAt: string
  photoIds: number[]
  extraPay?: CrewIssuePay
  fixTrade?: string
  extraAmount?: number
}

export type CrewIssueStatus = 'open' | 'handled' | 'dismissed' | 'withdrawn'

export type CrewIssuePayOffer = { agreedPay: number; added: number; included?: number }

export type CrewIssue = Omit<ShareCrewIssue, 'progress' | 'extraPay' | 'fixTrade' | 'extraAmount'> & {
  caseId: number
  crewAssignmentId: number
  trade: string
  crewName: string
  status: CrewIssueStatus
  todoId: number | null
  todoDone: boolean
  changeOrderId: number | null
  changeOrderNumber: number
  changeOrderStatus: ChangeOrder['status'] | ''
  changeOrderParked?: boolean
  resultUntold?: boolean
  payOffer?: CrewIssuePayOffer
  asksExtra?: boolean
  extraTotal?: number
  extraDeclined?: boolean
  takenOverFrom?: string
  fix?: CrewIssueFix
  fixers?: CrewFixer[]
  handledAt: string | null
  lineSentAt: string | null
}

export type CrewIssueInput = {
  name: string
  description: string
  waiting: boolean
  photoIds: number[]
  extraAmount?: number
}

export type CrewIssueReplyInput = {
  reply: string
}

export type MeasurementOpeningInput = {
  kind: 'door' | 'window'
  widthCm: number
  heightCm: number
  count: number
}

export type MeasurementInput = {
  name: string
  lengthCm: number
  widthCm: number
  heightCm: number
  note: string
  openings?: MeasurementOpeningInput[]
}

export type Measurement = MeasurementInput

export type CrewDrawingNames = { drawings?: string[]; hasDrawings?: boolean }

export type CrewReminder = CrewAssignment & { shareToken: string; sentAt?: string | null; work: CrewMessageItem[]; selections?: CrewSelectionCount } & CrewDrawingNames

export type AppointmentReminder = Appointment & { clientName: string; clientPhone: string; caseAddress: string; progressToken: string }

export type DayReminders = { crews: CrewReminder[]; appointments: AppointmentReminder[] }

export type SettlementTransfer = {
  lines: { name: string; due: number; reported: number }[]
  reportable: number
  reported: number
  dismissedReport?: DismissedTransferReport
}

export type CrewClaimStatus = 'pending' | 'recorded' | 'returned' | 'withdrawn'

export type CrewClaimPay = {
  agreed: number | null
  dayRate: number | null
  workerDays: number
  charged: number
  direct?: number
  recorded: number
  paid: number
  elsewhere: number
  stages?: CrewPayStage[]
  phoneAgreements?: PhoneAgreement[]
}

export type ShareCrewClaimStatus = CrewClaimStatus | 'paid'

export type ShareCrewClaim = {
  id: number
  amount: number
  description: string
  claimant: string
  status: ShareCrewClaimStatus
  returnReason: string
  createdAt: string
  resolvedAt: string | null
  photoIds: number[]
  resubmitted: boolean
  resubmission: boolean
  recordedAmount?: number
  adjustReason?: string
}

export type CrewClaim = Omit<ShareCrewClaim, 'status' | 'resubmission' | 'recordedAmount'> & {
  caseId: number
  crewAssignmentId: number
  trade: string
  crewName: string
  status: CrewClaimStatus
  expenseId: number | null
  expensePaid: boolean
  expenseAmount?: number | null
  resubmittedFrom: number | null
  pay?: CrewClaimPay
}

export type CrewClaimInput = {
  name: string
  amount: number
  description: string
  photoIds: number[]
  resubmittedFrom: number | null
}

export type CrewClaimRecordInput = {
  amount: number
  spentOn: string
  payee: string
  note: string
  paid: boolean
  paidOn: string
  expectedPayOn: string
  adjustReason: string
}

export type CrewClaimReturnInput = {
  reason: string
}

export type UninvoicedPayment = {
  paymentId: number
  milestoneId: number
  caseId: number
  caseName: string
  name: string
  label?: string
  kind: MilestoneKind
  amount: number
  paidOn: string
  method: PaymentMethod
  accountLast5: string
  clientName: string
  invoiceInfo: InvoiceInfo | null
}

export type IntakeHouseType = '' | 'new' | 'resale' | 'old'

export type ClientIntakeStatus = 'waiting' | 'submitted' | 'converted' | 'disabled'

export type ClientIntakeCreateInput = { label: string; note: string }

export type ClientIntakeAnswers = {
  contactName: string
  phone: string
  address: string
  areaPing: number
  areaText?: string
  budget: number
  budgetText?: string
  houseType: IntakeHouseType
  spaces: string
  finishBy: string
  lifestyle: IntakeLifestyle
}

export type IntakeLifestyle = {
  rooms?: string[]
  adults: number
  children: number
  elders: number
  pets: string[]
  cooking: string
  storage: string[]
  keepItems: string[]
  keepNote: string
  stylesLiked: string[]
  stylesDisliked: string[]
  styleNote: string
}

export type ClientIntakeInput = ClientIntakeAnswers & { photoIds: number[]; referencePhotoIds: number[] }

export type ClientIntake = ClientIntakeAnswers & {
  id: number
  token: string
  label: string
  note: string
  status: ClientIntakeStatus
  photoIds: number[]
  referencePhotoIds: number[]
  createdAt: string
  submittedAt: string | null
  updatedAt: string | null
  disabledAt: string | null
  caseId: number | null
  convertedAt: string | null
  lastOpenedAt: string | null
  openCount: number
  lastRemindedAt: string | null
  remindCount: number
  pausedAt?: string | null
  pauseReason?: string
  meetingOn?: string
  meetingMoving?: boolean
  meetingAt?: string
  portfolio?: PortfolioLink
}

export type IntakeMeetingInput = { meetingOn: string; meetingAt: string }

export type LeadStep =
  | 'intake_waiting'
  | 'intake_submitted'
  | 'case_created'
  | 'estimate_sent'
  | 'measured'
  | 'agreement_sent'
  | 'agreement_signed'
  | 'proposal_sent'
  | 'proposal_asked'
  | 'proposal_chosen'
  | 'quote_sent'

export type LeadActionKind =
  | 'send_intake'
  | 'remind_intake'
  | 'create_case'
  | 'design_step'
  | 'open_case'
  | 'open_agreement'
  | 'open_proposal'
  | 'open_quote'
  | 'remind_client'
  | 'answer_client'

export type LeadReplyAbout = 'needs' | 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons' | 'item_sizes' | 'selections' | 'appointments'

export type LeadKind = 'intake' | 'case'

export type Lead = {
  kind: LeadKind
  id: number
  name: string
  clientName?: string
  token?: string
  step: LeadStep
  waitingFor: 'client' | 'designer'
  idleDays: number
  stale: boolean
  expired?: boolean
  budget?: number
  budgetText?: string
  estimate?: EstimateRange
  action: { kind: LeadActionKind; targetId?: number; about?: LeadReplyAbout }
  nextStep?: DesignStageStep
  intakeAnswered?: boolean
  reminder?: CaseClientTodo
  lastRemindedAt?: string
  remindCount?: number
  nextAppointment?: { startsOn: string; startsAt: string; title: string }
  metOn?: string
  phone?: string
  address?: string
  areaPing?: number
}

export type PausedLead = { kind: LeadKind; id: number; name: string; reason: string; pausedAt: string }

export type LeadYear = { came: number; design: number; construction: number }

export type LeadBoard = { leads: Lead[]; paused: PausedLead[]; year: LeadYear }

export type StaleLead = Pick<Lead, 'kind' | 'id' | 'name'>

export type LeadPauseInput = { reason: string }

export type ClientIntakeForm = ClientIntakeAnswers & {
  label: string
  photoIds: number[]
  referencePhotoIds: number[]
  submittedAt: string | null
  locked: boolean
}

export type ClientIntakeShare = {
  kind: 'client_intake'
  studio?: Studio
  logo?: StudioLogo
  color?: string
  intake: ClientIntakeForm
}

export type ExtraRevisionInput = {
  number: number
}

export type ValidUntilInput = {
  validUntil: string
}

export type CrewStatementClaim = {
  caseName: string
  claimedOn: string
  amount: number
  description: string
  status: 'pending' | 'returned'
  returnReason: string
  resubmitted: boolean
}

export type CrewContactClaim = {
  id: number
  caseId: number
  caseName: string
  crewAssignmentId: number
  crewName: string
  claimant: string
  resubmitted: boolean
  trade: string
  amount: number
  description: string
  status: ShareCrewClaimStatus
  returnReason: string
  createdAt: string
  pay?: CrewClaimPay
}

export type CrewNameDismissalInput = {
  name: string
}

export type PaymentDueInput = { dueOn: string }

export type ShareOtherDue = {
  lines: { name: string; amount: number; dueOn: string; reportableId?: number }[]
  total: number
}

export type ShareInstallments = {
  planned: boolean
  lines: ShareMoneyLine[]
  current?: number
  paid: number
  thisTime: number
  after: number
  designCredit?: number
  quoteGap?: string
}

export type StarterCatalogResult = {
  added: number
}

export type DeletedCatalogResult = {
  deleted: number
}

export type CrewClaimBatchRecordInput = {
  claimIds: number[]
  paid: boolean
  paidOn: string
  expectedPayOn: string
}

export type SelectionsReminder = { lastRemindedAt: string | null; remindCount: number }

export type CrewLastPay = { amount: number; trade: string; caseId: number; caseName: string; startsOn: string; perDay?: boolean; fromPriceQuote?: boolean }

export type MilestoneSplitBase = { total: number; basis: '' | 'quote' | 'contract'; signedVersion?: number; finalPayment?: number }

export type ChangeOrderBillingPeriod = { number: number; name: string }

export type ChangeOrderBilling = { merged: boolean; newPeriod?: boolean; periods: ChangeOrderBillingPeriod[]; overpaid?: number }

export type CrewAgreedPayInput = { agreedPay: number | null; dayRate?: number | null; extras?: CrewExtraInPay[] }

export type ClientTodoDoneInput = { name: string; reply: string; photoIds: number[] }

export type CrewAgreedPaySaved = CrewAssignment & { shareToken: string; undoKey?: string }

export type ProgressStageItem = { trade: string; startsOn: string; endsOn: string }

export type ProgressStage = {
  phase: 'not_started' | 'working' | 'unscheduled' | 'finished' | 'accepted'
  startsOn?: string
  firstEntryOn?: string
  current: ProgressStageItem[]
  next: ProgressStageItem[]
  checking?: string[]
  percent?: number
  design?: ClientDesignStage
}

export type ReportAcceptedCase = {
  caseId: number
  caseName: string
  acceptedOn: string
  contractTotal: number
  contractTax?: number
  estimatedCost: number
  missingCostItems: number
  expenseTotal: number
  finishedCost?: number
  costsIncomplete?: boolean
}

export type ClientDoneTask = { id: number; title: string; doneOn: string; photoIds: number[]; acked: boolean; ackNote: string }

export type TodoAckInput = { note: string }

export type CrewPayAck = { at: string; by: string; amount: number; perDay?: boolean }

export type CrewPayAckInput = { name: string; amount: number; perDay: boolean }

export type CrewLaborReportInput = { name: string; workOn: string; workers: number; note: string }

export type CrewLaborDayInput = { workers: number; note: string }
export type ClientItemStatus = 'pending' | 'bought' | 'delivered'
export type ClientItemInput = { name: string; quantity: number; specNote: string; neededBy: string; trade: string; status?: ClientItemStatus; needsSize: boolean; budget?: number }
export type ClientItemStatusInput = { status: ClientItemStatus }
export type ClientItem = ClientItemInput & { id: number; caseId: number; status: ClientItemStatus; statusBy: '' | 'client' | 'designer'; statusAt: string | null; createdAt: string; size: ClientItemSize; selectionId?: number; chosenSpec?: string }
export type CaseClientItems = { items: ClientItem[]; progressToken: string; trades: { trade: string; startsOn: string }[] }
export type ShareClientItem = Omit<ClientItemInput, 'status' | 'needsSize' | 'budget'> & { id: number; status: ClientItemStatus; dueSoon: boolean; overdue: boolean; sizeOnly?: boolean; size?: ShareClientItemSize }
export type ClientItemPlan = '' | 'keep' | 'buy' | 'undecided'
export type ClientItemVoltage = '' | '110' | '220' | 'unknown'
export type ClientItemSizeGap = 'plan' | 'width' | 'depth' | 'height'
export type ClientItemSpec = { plan: ClientItemPlan; brandModel: string; widthMm: number; depthMm: number; heightMm: number; voltage: ClientItemVoltage }
export type ClientItemSize = ClientItemSpec & { photoIds: number[]; gaps: ClientItemSizeGap[]; revision: number; by: '' | 'client' | 'designer'; at: string | null; used: ClientItemSpec | null; changed: boolean }
export type ShareClientItemSize = ClientItemSpec & { photoIds: number[]; gaps: ClientItemSizeGap[]; revision: number; used: boolean }
export type ClientItemSizeInput = ClientItemSpec & { seen: number }
export type ClientItemSizeReplyInput = ClientItemSizeInput & { photoIds: number[] }
export type ClientItemsAskInput = { names: string[] }
export type SeenClientItemSizeInput = { id: number; seen: number }
export type ClientItemSizesUsedInput = { items: SeenClientItemSizeInput[]; used: boolean }
export type TaxPeriodPayment = {
  paymentId: number
  caseId: number
  caseName: string
  name: string
  kind: MilestoneKind
  paidOn: string
  receiptNo: string
  amount: number
  net: number
  tax: number
}

export type TaxPeriodTotals = { count: number; amount: number; net: number; tax: number }

export type TaxPeriodInput = {
  expenseId: number
  caseId: number
  caseName: string
  spentOn: string
  payee: string
  invoiceNo: string
  advance: boolean
  amount: number
  net: number
  tax: number
}

export type TaxPeriodRefund = {
  refundId: number
  caseId: number
  caseName: string
  refundedOn: string
  amount: number
  net: number
  tax: number
  creditNoteNo: string
  originalInvoiceNo: string
}

export type TaxPeriodReport = {
  period: string
  from: string
  to: string
  issuesInvoices: boolean
  invoiced: TaxPeriodPayment[]
  totals: TaxPeriodTotals
  uninvoicedCount: number
  uninvoicedTotal: number
  refunds: TaxPeriodRefund[]
  refundTotals: TaxPeriodTotals
  outputTotals: TaxPeriodTotals
  inputs: TaxPeriodInput[]
  inputTotals: TaxPeriodTotals
  estimatedTax: number
}
export type BeforeAfterPairInput = { space: string; beforePhotoId: number; afterPhotoId: number }
export type BeforeAfterOrderInput = { pairIds: number[] }
export type BeforeAfterPair = BeforeAfterPairInput & { id: number; caseId: number; position: number }
export type PairablePhotoSource = 'site_log' | 'change_order' | 'punch_item' | 'punch_fix' | 'selection' | 'crew' | 'photo_spot'
export type PairablePhoto = { id: number; source: PairablePhotoSource; label: string; takenOn: string }
export type CaseBeforeAfter = { pairs: BeforeAfterPair[]; photos: PairablePhoto[] }
export type ShareBeforeAfterPair = { id: number; space: string; beforePhotoId: number; afterPhotoId: number }

export type AnnualMonth = { month: string; received: number; spent: number; net: number; advanceIn: number; advanceOut: number; studioCosts?: number; afterStudioCosts?: number }

export type AnnualCase = { caseId: number; caseName: string; contractTotal: number; received: number; spent: number; net: number; accepted?: boolean; costsIncomplete?: boolean }

export type AnnualSummary = {
  year: string
  from: string
  to: string
  asOf: string
  studio: Studio
  months: AnnualMonth[]
  received: number
  spent: number
  net: number
  advanceIn: number
  advanceOut: number
  receivedByMethod: MethodTotal[]
  cases: AnnualCase[]
  studioCosts?: number
  afterStudioCosts?: number
}

export type PayeeAnnualExpense = {
  expenseId: number
  caseId: number
  caseName: string
  paidOn: string
  payee: string
  trade: string
  note: string
  amount: number
  advance: boolean
  laborReceipt?: LaborReceiptMark
}

export type PayeeAnnualRow = {
  key: string
  crewId: number
  name: string
  aliases: string[]
  trades: string[]
  paid: number
  count: number
  largeCount: number
  advance: number
  expenses: PayeeAnnualExpense[]
}

export type PayeeAnnual = {
  year: string
  from: string
  to: string
  asOf: string
  studio: Studio
  largeThreshold: number
  paid: number
  count: number
  largeCount: number
  advance: number
  payees: PayeeAnnualRow[]
}

export type YearEndList<T> = {
  count: number
  amount: number
  items: T[]
}

export type YearEndPayment = {
  paymentId: number
  caseId: number
  caseName: string
  name: string
  paidOn: string
  amount: number
}

export type YearEndRequest = {
  milestoneId: number
  caseId: number
  caseName: string
  name: string
  requestedOn: string
  daysOverdue: number
  amount: number
}

export type YearEndExpense = {
  expenseId: number
  caseId: number
  caseName: string
  spentOn: string
  payee: string
  trade: string
  amount: number
}

export type YearEndPayee = {
  payee: string
  count: number
  paid: number
  largeCount: number
}

export type YearEndPeriod = {
  period: string
  from: string
  to: string
  salesCount: number
  salesAmount: number
  salesTax: number
  refundCount: number
  refundAmount: number
  refundTax: number
  inputCount: number
  inputTax: number
  estimatedTax: number
  uninvoicedCount: number
  uninvoicedAmount: number
}

export type YearEndCheck = {
  year: string
  from: string
  to: string
  asOf: string
  issuesInvoices: boolean
  hasTaxId: boolean
  uninvoiced: YearEndList<YearEndPayment>
  unpaidRequests: YearEndList<YearEndRequest>
  missingReceipts: YearEndList<YearEndExpense>
  missingInputInvoices: YearEndList<YearEndExpense>
  unlistedPayees: YearEndList<YearEndPayee>
  periods: YearEndPeriod[]
  openOverpayments?: YearEndList<OpenOverpayment>
  refunds?: YearEndList<YearEndRefund>
  laborReceiptsMade?: number
  unsignedLaborReceipts?: YearEndList<YearEndLaborReceipt>
}

export type CatalogPriceAdjustInput = {
  trades: string[]
  mode: 'percent' | 'amount'
  value: number
  includeCost: boolean
  keepPrice: boolean
  keepMargin: boolean
  itemIds: number[] | null
  seen: PriceCheckItem[] | null
}

export type CatalogPriceChange = {
  id: number
  trade: string
  name: string
  unit: string
  brandModel: string
  oldPrice: number
  newPrice: number
  oldCost: number
  newCost: number
  clamped: boolean
}

export type CatalogPriceAdjustResult = {
  trades: string[]
  changes: CatalogPriceChange[]
  clamped: number
  noCost: number
}

export type ClientFeedbackInput = { rating: number; comment: string; displayName: string; consentPhotos: boolean; consentQuote: boolean }
export type ClientFeedback = ClientFeedbackInput & { id: number; caseId: number; submittedAt: string; updatedAt: string }
export type StudioFeedback = ClientFeedback & { caseName: string; caseArchived: boolean }
export type CaseFeedback = {
  feedback: ClientFeedback | null
  accepted: boolean
  progressToken: string
  editableUntil: string | null
  lastRemindedAt: string | null
  remindCount: number
}
export type ShareFeedback = ClientFeedbackInput & { submitted: boolean; submittedAt: string | null; editableUntil: string | null; editable: boolean }

export type InvoiceBuyerType = '' | 'personal' | 'company'

export type InvoiceInfoInput = { buyerType: InvoiceBuyerType; buyerName: string; taxId: string; carrier: string }

export type InvoiceInfo = InvoiceInfoInput & { source: 'designer' | 'client'; updatedAt: string | null }
export type CrewScheduleLaborInput = { name: string; workers: number }
export type HandoverItemInput = { name: string; quantity: number; note: string; photoId: number | null }
export type HandoverItem = HandoverItemInput & { id: number; caseId: number; position: number; receivedAt: string | null; createdAt: string }
export type Handover = { items: HandoverItem[]; signedAt: string | null; signedBy: string; signed: boolean }
export type CaseHandover = Handover & {
  token: string
  sharedAt: string | null
  openedAt: string | null
  lastRemindedAt: string | null
  remindCount: number
  heldRetention?: HeldRetention
}


export type CrewInsuranceInput = {
  expiresOn: string
  note: string
}

export type CrewInsurance = CrewInsuranceInput & {
  updatedAt: string | null
  updatedBy: '' | 'designer' | 'crew'
}

export type CrewAssignmentInsurance = {
  contactId: number
  expiresOn: string
  note: string
  phone: string
}

export type ScheduledCrew = CrewAssignment & {
  insurance?: CrewAssignmentInsurance
}

export type StopNoticeInput = {
  title: string
  startsOn: string
  endsOn: string
  message: string
  caseIds: number[]
}

export type StopNoticeCrew = { assignmentId: number; trade: string; crewName: string; startsOn: string; endsOn: string; sentAt: string | null; confirmedAt?: string | null }

export type StopNoticeCase = { caseId: number; name: string; clientName: string; clientSentAt: string | null; crews: StopNoticeCrew[] }

export type StopNoticeSentInput = { caseId: number; assignmentId: number }

export type StopNoticeBilling = {
  milestoneId: number
  caseId: number
  name: string
  ordinal: number
  amount: number
  readyNow: boolean
  readyOn: string
  triggerKind: BillingTriggerKind
  trade?: string
}

export type StopNoticeResumeCrew = { assignmentId: number; trade: string; crewName: string; entersOn: string; startsOn: string; endsOn: string; confirmedAt: string | null }

export type StopNoticeResumeCase = {
  caseId: number
  name: string
  clientName: string
  address: string
  workHours: string
  resumesOn: string
  firstWeekEndsOn: string
  crews: StopNoticeResumeCrew[]
}

export type StopNoticeResume = { cases: StopNoticeResumeCase[] }

export type StopNotice = Omit<StopNoticeInput, 'caseIds'> & {
  id: number
  cases: StopNoticeCase[]
  billing: StopNoticeBilling[]
  resume?: StopNoticeResume | null
  createdAt: string
  updatedAt: string
}

export type ShareStopNotice = { title: string; startsOn: string; endsOn: string; message: string; caseNames?: string[]; resumesOn?: string }

export type WarrantyCheckin = { sentAt: string | null; progressToken: string }

export type BankStatementInput = { text: string }

export type BankMatchKind = 'milestone' | 'report' | 'batch'

export type BankMatchCandidate = {
  kind: BankMatchKind
  id: number
  milestoneId: number
  caseId: number
  caseName: string
  clientName: string
  name: string
  amount: number
  accountLast5: string
  reportedBy: string
}

export type DepositConfidence = 'recorded' | 'amount_tail' | 'amount' | 'partial' | 'none' | 'ambiguous'

export type RecordedPayment = { caseId: number; caseName: string; clientName: string; name: string }

export type BankMatchLine = {
  line: number
  date: string
  amount: number
  tail: string
  text: string
  confidence: DepositConfidence
  suggestion: BankMatchCandidate | null
  nameMatch: boolean
  alternatives: BankMatchCandidate[]
  recorded: RecordedPayment | null
}

export type BankStatementMatch = { lines: BankMatchLine[]; ignoredLines: number }

export type ExpenseMatchStatus = 'recorded' | 'possible' | 'none'

export type ExpenseMatchCandidate = {
  id: number
  caseId: number
  caseName: string
  payee: string
  trade: string
  amount: number
  spentOn: string
  paid: boolean
  paidOn: string
  expectedPayOn: string
  dayGap: number
  crewName?: string
  studioCostId?: number
}

export type ExpenseMatchLine = {
  line: number
  date: string
  amount: number
  merchant: string
  text: string
  status: ExpenseMatchStatus
  recorded: ExpenseMatchCandidate | null
  possible: ExpenseMatchCandidate[]
  together?: ExpenseMatchCandidate[]
  contested?: boolean
}

export type ExpenseStatementMatch = { lines: ExpenseMatchLine[]; ignoredLines: number }

export type CrewOwnHandoff = { note: string; photoIds: number[] }

export type CrewHandoff = CrewOwnHandoff & { hiddenAt: string | null }

export type ShareCrewHandoff = CrewOwnHandoff & { trade: string; crewName: string; doneOn: string }

export type CrewHandoffHiddenInput = { hidden: boolean }

export type ShareClosing = {
  handover: { signedAt: string; signedBy: string; items: { name: string; quantity: number; note: string; receivedAt: string | null }[] } | null
  settlement: SettlementRecord | null
}

export type TaskSnooze = {
  taskKey: string
  fingerprint: string
  until: string
}

export type TaskSnoozeInput = TaskSnooze

export type TaskSnoozeClearInput = {
  taskKey: string
  fingerprint: string
}

export type CrewRework = {
  requestedAt: string
  note: string
  photoIds: number[]
  doneAt: string | null
  doneBy: string
  doneNote: string
}

export type CrewDoneConfirmInput = { confirmed: boolean }

export type CrewReworkInput = { note: string; photoIds: number[] }

export type CrewReworkDoneInput = { name: string; note: string; photoIds: number[] }
export type MaterialOrderInput = {
  item: string
  vendor: string
  note: string
  trade: string
  orderedOn: string
  expectedOn: string
  selectionId: number | null
}

export type MaterialOrderWarning = 'late_for_crew' | 'overdue'

export type MaterialOrder = MaterialOrderInput & {
  id: number
  caseId: number
  arrivedOn: string
  crewStartsOn: string
  crewVisitId?: number
  warnings: MaterialOrderWarning[]
  expenseId: number | null
  expenseAmount: number
  createdAt: string
  selectionState?: 'changed' | 'reopened'
  selectionNow?: string
  askedOn?: string
}

export type SelectionToOrder = {
  selectionId: number
  location: string
  item: string
  spec: string
  trade: string
  vendor: string
  leadDays: number
  inStock?: boolean
  crewStartsOn: string
  orderBy: string
  placement?: PlacementKind
  priceUnsigned: boolean
  previouslyItem: string
  changing?: boolean
}

export type SelectionOrders = { toOrder: SelectionToOrder[]; crewSupplied: SelectionToOrder[] }

export type DueSelectionOrder = Pick<SelectionToOrder, 'trade' | 'crewStartsOn' | 'orderBy' | 'placement'> & { name: string }

export type SelectionOrderInput = { selectionId: number; vendor: string; note: string }

export type SelectionOrdersInput = { orders: SelectionOrderInput[]; crewSupplied: number[] }

export type SelectionCrewSuppliedInput = { selectionIds: number[]; supplied: boolean }

export type SelectionLeadDaysInput = { leadDays: number; vendor: string }

export type CaseMaterialOrders = { orders: MaterialOrder[]; trades: { trade: string; startsOn: string }[] }

export type OpenMaterialOrder = MaterialOrder & { caseName: string; caseAddress: string; photoId?: number }

export type OpenMaterialOrders = { orders: OpenMaterialOrder[] }

export type ProposalColor = { name: string; hex: string }

export type ProposalItemInput = { photoId: number; title: string; spec: string; reaction?: ProposalReaction | ''; cover?: boolean }

export type ProposalSectionInput = { name: string; description: string; colors: ProposalColor[]; items: ProposalItemInput[] }

export type ProposalOptionInput = { name: string; description: string; sections: ProposalSectionInput[] }

export type ProposalInput = { title: string; designerNote: string; options: ProposalOptionInput[] }

export type ProposalReaction = 'like' | 'dislike'

export type ProposalItem = ProposalItemInput & { id: number; reaction: ProposalReaction | ''; reactionInPerson?: boolean }

export type ProposalSection = { id: number; name: string; description: string; colors: ProposalColor[]; items: ProposalItem[] }

export type ProposalOption = { id: number; name: string; description: string; chosen: boolean; chosenInPerson?: boolean; sections: ProposalSection[] }

export type Proposal = {
  id: number
  caseId: number
  groupId: number
  version: number
  latestId?: number
  title: string
  designerNote?: string
  status: 'draft' | 'sent' | 'confirmed' | 'asked'
  createdAt: string
  updatedAt: string
  sentAt: string | null
  confirmedAt: string | null
  confirmedBy: string
  askedAt: string | null
  askedBy: string
  comment: string
  inPersonAt?: string
  superseded: boolean
  options: ProposalOption[]
  revision?: ProposalRevision
  shareToken?: string
  lastRemindedAt?: string
  remindCount?: number
}

export type ProposalRevision = { number: number; included: number; billed?: number; extra?: ExtraRevision }

export type ShareProposal = Proposal & { latestVersion: number; latestToken?: string; since?: ProposalSince }

export type ShareAgreedProposal = { id: number; title: string; confirmedAt: string; token: string }

export type ProposalReactionInput = { itemId: number; reaction: ProposalReaction }

export type ProposalSelectionItemInput = { itemId: number; name: string; trade: string }

export type ProposalSelectionsInput = { items: ProposalSelectionItemInput[] }

export type ProposalSelection = { itemId: number; selectionId: number }

export type ProposalReplyInput = { name: string; optionId: number; asksChange: boolean; comment: string; reactions: ProposalReactionInput[] }

export type DesignFeeMode = 'area' | 'lump'

export type DesignCreditMode = 'none' | 'percent' | 'amount'

export type DesignDeliverable = { name: string; count: number; unit: string }

export type DesignInstallmentInput = { name: string; percent: number }

export type DesignInstallment = DesignInstallmentInput & { amount: number }

export type DesignAgreementInput = {
  feeMode: DesignFeeMode
  areaMilli: number
  unitPrice: number
  lumpSum: number
  taxRate: number
  deliverables: DesignDeliverable[]
  includedRevisions: number
  extraRevisionFee: number
  expectedDays: number
  terms: string
  validUntil: string
  creditMode: DesignCreditMode
  creditPercent: number
  creditAmount: number
  installments: DesignInstallmentInput[]
}

export type DesignAgreement = Omit<DesignAgreementInput, 'installments'> & {
  id: number
  caseId: number
  version: number
  status: 'draft' | 'sent' | 'confirmed'
  installments: DesignInstallment[]
  fee: number
  tax: number
  total: number
  credit: number
  billedBefore: number
  createdAt: string
  updatedAt: string
  sentAt: string | null
  confirmedAt: string | null
  confirmedBy: string
  superseded: boolean
  expired: boolean
  shareToken?: string
  latestId?: number
  manualFees?: { name: string; amount: number }[]
  lastRemindedAt?: string
  remindCount?: number
}

export type ShareDesignAgreement = DesignAgreement & { latestVersion: number; latestSigned: boolean; latestToken?: string }

export type ShareSignedDesignAgreement = { version: number; total: number; confirmedAt: string; token: string }

export type MaterialInput = {
  trade: string
  name: string
  spec: string
  vendor: string
  vendorContact: string
  price: number
  unit: string
  note: string
  photoIds: number[]
  leadDays: number
}

export type Material = MaterialInput & { id: number; createdAt: string; updatedAt: string }

export type SavedMaterial = { material: Material; created: boolean }

export type DesignStepKind = '' | 'measure' | 'layout' | 'proposal' | 'revision' | 'drawings' | 'quote'

export type DesignStepProof = 'measured' | 'proposal_sent' | 'revision_chosen' | 'quote_confirmed'

export type DesignStep = {
  id: number
  caseId: number
  kind: DesignStepKind
  name: string
  dueOn: string
  changedFrom?: string
  doneAt: string | null
  skippedAt?: string
  proof?: DesignStepProof
  finished: boolean
  unseenChangeFrom?: string
  changeSeenAt?: string
  createdAt: string
}

export type DesignSchedule = {
  steps: DesignStep[]
  startOn: string
  started: boolean
  signed: boolean
  progressToken: string
  agreedEnd?: AgreedDesignEnd
  promisedDays?: number
}

export type AgreedDesignEnd = {
  days: number
  startOn: string
  endOn: string
  basis: 'signed' | 'awaiting_first_fee' | 'first_fee'
  waitingExcluded: boolean
}

export type DueDesignStep = Pick<DesignStep, 'name' | 'dueOn'> & { kind?: DesignStepKind }

export type ShareDesignStep = { name: string; dueOn: string; changedFrom?: string; done: boolean }

export type DesignDateChange = { stepId: number; name: string; from: string; dueOn: string }

export type SeenDesignDate = { stepId: number; dueOn: string }

export type DesignDatesSeenInput = { dates: SeenDesignDate[] }

export type DesignStepSkipInput = { skipped: boolean }

export type DesignStepsStartInput = { startOn: string }

export type DesignStepInput = { name: string; dueOn: string; kind: DesignStepKind; done: boolean }

export type DesignStepUpdateInput = { name: string; dueOn: string; shiftLater: boolean }

export type DesignStepsDoneInput = { stepIds: number[]; done: boolean }

export type EstimateLevel = 'basic' | 'standard' | 'premium'

export type EstimateRange = { low: number; high: number }

export type EstimateLineBasis = '' | 'cases' | 'remembered' | 'manual'

export type EstimateLineInput = { name: string; included: boolean; low: number; high: number; basis: EstimateLineBasis; cases: number }

export type EstimateInput = {
  areaMilli: number
  houseType: IntakeHouseType
  level: EstimateLevel
  taxRate: number
  lines: EstimateLineInput[]
  raises: string
  lowers: string
}

export type Estimate = EstimateInput & {
  id: number
  caseId: number
  version: number
  status: 'draft' | 'sent'
  subtotal: EstimateRange
  tax: EstimateRange
  total: EstimateRange
  createdAt: string
  updatedAt: string
  sentAt: string | null
  givenAt: string | null
  superseded: boolean
  latestId: number
  shareToken?: string
}

export type CaseEstimates = { budget: number; budgetText: string; estimates: Estimate[] }

export type EstimateSource = { cases: number; sameHouseType: boolean; missingArea: number; needed: number; from: string; to: string }

export type EstimateSuggestion = { source: EstimateSource; lines: EstimateLineInput[]; raises: string; lowers: string }

export type ClientEstimate = Pick<EstimateInput, 'areaMilli' | 'houseType' | 'level' | 'taxRate' | 'raises' | 'lowers'> &
  Pick<Estimate, 'subtotal' | 'tax' | 'total'> & {
    included: ({ name: string } & EstimateRange)[]
    excluded: string[]
  }

export type ShareEstimate = ClientEstimate & {
  version: number
  sentAt: string | null
  quoteSent: boolean
  latestVersion: number
  latestToken?: string
}

export type NeedPriority = 'must' | 'want' | 'budget' | 'fact'

export type NeedStatus = 'open' | 'planned' | 'skipped'

export type NeedInput = {
  space: string
  text: string
  priority: NeedPriority
  sourceKey: string
}

export type NeedsInput = { needs: NeedInput[] }

export type NeedStatusInput = { status: NeedStatus; reason: string }

export type ListNoteInput = { id: number; note: string }

export type NeedAdditionInput = Omit<NeedInput, 'sourceKey'>

export type ConfirmNeedsInput = {
  name: string
  seen: string
  notes: ListNoteInput[]
  added: NeedAdditionInput[]
}

export type AskNeedsChangeInput = ConfirmNeedsInput & { message: string }

export type Need = NeedInput & {
  id: number
  clientNote: string
  addedByClient: boolean
  status: NeedStatus
  skipReason: string
  needsReview: boolean
  createdAt: string
  landings?: NeedLanding[]
}

export type NeedLine = {
  id: number
  space: string
  text: string
  priority: NeedPriority
  note: string
  addedByClient: boolean
  skipReason: string
}

export type ListConfirmation<L> = {
  version: number
  lines: L[]
  confirmedAt: string
  confirmedBy: string
}

export type ListAsk<L> = { message: string; lines: L[]; lineIds: number[]; askedAt: string; askedBy: string; answered: boolean }

export type ClientList<L> = {
  lines: L[]
  awaiting: boolean
  unsent?: boolean
  seen: string
  confirmed: ListConfirmation<L> | null
  ask?: ListAsk<L>
  previous?: L[]
}

export type NeedConfirmation = ListConfirmation<NeedLine>

export type NeedList = {
  needs: Need[]
  awaiting: boolean
  unsent?: boolean
  sentLines?: NeedLine[]
  ask?: ListAsk<NeedLine>
  confirmations: NeedConfirmation[]
  shareToken: string
  sentAt: string | null
  rooms: string[]
  intake: { spaces: string; lifestyle: IntakeLifestyle }
  caseNotes?: string
  things?: LandingThing[]
}

export type ClientNeeds = ClientList<NeedLine>

export type ShareConfirmedList = { title: string; confirmedAt: string; token: string; undecided?: number }

export type OutletInput = {
  space: string
  kind: string
  quantity: number
  heightCm: number | null
  purpose: string
  note: string
}

export type OutletsInput = { outlets: OutletInput[] }

export type OutletAdditionInput = Pick<OutletInput, 'space' | 'purpose'>

export type ConfirmOutletsInput = {
  name: string
  seen: string
  notes: ListNoteInput[]
  added: OutletAdditionInput[]
}

export type AskOutletsChangeInput = ConfirmOutletsInput & { message: string }

export type CrewChangesSeenInput = { seen: string }

export type OutletLine = OutletInput & { id: number; clientNote: string; addedByClient: boolean }

export type Outlet = OutletLine & { needsReview: boolean; createdAt: string }

export type OutletList = {
  outlets: Outlet[]
  awaiting: boolean
  unsent?: boolean
  sentLines?: OutletLine[]
  ask?: ListAsk<OutletLine>
  confirmations: ListConfirmation<OutletLine>[]
  shareToken: string
  sentAt: string | null
  rooms: string[]
  airconCircuits?: AirconCircuit[]
}

export type ListSource = { caseId: number; name: string; count: number }

export type ClientOutlets = ClientList<OutletLine>

export type CrewOutletLine = OutletInput & { id: number; checking?: boolean }

export type ShareCrewOutlets = {
  lines: CrewOutletLine[]
  confirmedAt: string | null
  revising?: boolean
}

export type CabinetKind = '系統櫃' | '木作' | '廚具' | '業主想加'

export type CabinetForm = '高櫃' | '半高櫃' | '矮櫃' | '吊櫃' | ''

export type CabinetInput = {
  space: string
  name: string
  kind: CabinetKind
  form: CabinetForm
  widthCm: number | null
  depthCm: number | null
  heightCm: number | null
  toCeiling: boolean
  door: string
  board: string
  hardware: string
  interior: string
  note: string
  holds?: CabinetHolds
}

export type CabinetsInput = { cabinets: CabinetInput[] }

export type CabinetAdditionInput = Pick<CabinetInput, 'space' | 'name'>

export type ConfirmCabinetsInput = {
  name: string
  seen: string
  notes: ListNoteInput[]
  added: CabinetAdditionInput[]
}

export type AskCabinetsChangeInput = ConfirmCabinetsInput & { message: string }

export type CabinetLine = CabinetInput & { id: number; clientNote: string; addedByClient: boolean }

export type Cabinet = CabinetLine & { needsReview: boolean; createdAt: string }

export type CabinetList = {
  cabinets: Cabinet[]
  awaiting: boolean
  unsent?: boolean
  sentLines?: CabinetLine[]
  ask?: ListAsk<CabinetLine>
  confirmations: ListConfirmation<CabinetLine>[]
  shareToken: string
  sentAt: string | null
  rooms: string[]
}

export type ClientCabinets = ClientList<CabinetLine>

export type LightInput = {
  space: string
  kind: string
  quantity: number
  lengthCm: number | null
  watts: number | null
  kelvin: number | null
  purpose: string
  model: string
  hole: string
  note: string
}

export type LightsInput = { lights: LightInput[] }

export type LightAdditionInput = Pick<LightInput, 'space' | 'purpose'>

export type ConfirmLightsInput = {
  name: string
  seen: string
  notes: ListNoteInput[]
  added: LightAdditionInput[]
}

export type AskLightsChangeInput = ConfirmLightsInput & { message: string }

export type LightLine = LightInput & { id: number; clientNote: string; addedByClient: boolean }

export type Light = LightLine & { needsReview: boolean; createdAt: string }

export type LightSpace = { name: string; names: string[]; areaCm2: number; outlets: number; switch: boolean }

export type LightList = {
  lights: Light[]
  spaces: LightSpace[]
  wiringListed: boolean
  awaiting: boolean
  unsent?: boolean
  sentLines?: LightLine[]
  ask?: ListAsk<LightLine>
  confirmations: ListConfirmation<LightLine>[]
  shareToken: string
  sentAt: string | null
  rooms: string[]
}

export type ClientLights = ClientList<LightLine>

export type CrewLightLine = LightInput & { id: number; checking?: boolean }

export type ShareCrewLights = {
  lines: CrewLightLine[]
  confirmedAt: string | null
  version?: number
  revising?: boolean
}

export type SurfaceKey = 'floor' | 'wall' | 'ceiling' | 'skirting'

export type SurfaceFinishInput = {
  part: string
  widthCm: number
  heightCm: number
  selectionId: number
  material: string
  wastePercent: number
  skipped: boolean
}

export type SurfaceInput = { space: string; surface: SurfaceKey; finishes: SurfaceFinishInput[] }

export type SurfacesInput = { surfaces: SurfaceInput[] }

export type SurfaceFinish = SurfaceFinishInput & { id: number; space: string; surface: SurfaceKey }

export type SurfaceChoice = {
  id: number
  location: string
  item: string
  spec: string
  trade: string
  options: number
  status: 'waiting' | 'rejected' | 'unsigned' | 'confirmed'
  photoId?: number
}

export type SurfaceSchedule = { rooms: Measurement[]; choices: SurfaceChoice[]; finishes: SurfaceFinish[] }

export type CrewCabinetLine = CabinetInput & { id: number; checking?: boolean }

export type ShareCrewCabinets = {
  lines: CrewCabinetLine[]
  confirmedAt: string | null
  version?: number
  revising?: boolean
}

export type CrewPriceMode = 'unit' | 'lump'

export type CrewPriceLine = {
  id: number
  name: string
  spec: string
  space: string
  unit: string
  quantityMilli: number
  askedUnit: string
  askedQuantityMilli: number
  selectionId?: number
  material?: string
  askedMaterial?: string
}

export type CrewPriceAnswer = {
  mode: CrewPriceMode
  lines: { lineId: number; unitPrice: number; declined: boolean; pricedUnit: string; pricedQuantityMilli: number }[]
  lumpSum: number
  withMaterials: boolean | null
  validUntil: string
  remark: string
}

export type CrewPricedLine = {
  lineId: number
  state: 'priced' | 'lump' | 'missing' | 'declined' | 'unit_changed'
  unitPrice: number
  amount: number
  pricedUnit: string
  pricedQuantityMilli: number
  quantityChanged: boolean
  pricedMaterial?: string
  materialChanged?: boolean
}

export type CrewPriceResult = { total: number; unpriced: number; outdated: boolean; lines: CrewPricedLine[] }

export type CrewPriceQuote = {
  id: number
  crewContactId: number
  crewName: string
  shareToken: string
  sentAt: string | null
  openedAt: string | null
  submittedAt: string | null
  revision: number
  unseen: boolean
  used: boolean
  changedAfterUse: boolean
  usedTotal: number
  answer: CrewPriceAnswer | null
  result: CrewPriceResult | null
  pasted?: boolean
  sourceText?: string
}

export type CrewPriceRequest = {
  id: number
  trade: string
  location: string
  note: string
  lines: CrewPriceLine[]
  quotes: CrewPriceQuote[]
  createdAt: string
}

export type CrewPriceMaterial = { selectionId: number; location: string; item: string; trade: string; text: string; confirmedAt: string; replacedIds: number[] }

export type CaseCrewPrices = { location: string; requests: CrewPriceRequest[]; materials?: CrewPriceMaterial[] }

export type CrewPriceSheet = {
  trade: string
  crewName: string
  location: string
  note: string
  lines: CrewPriceLine[]
  answer: CrewPriceAnswer | null
  unsent: boolean
  submittedAt: string | null
  used: boolean
}

export type CrewPriceLineInput = { name: string; spec: string; space: string; unit: string; quantityMilli: number; selectionId: number }

export type CrewPriceAskInput = { trade: string; location: string; note: string; lines: CrewPriceLineInput[]; crewContactIds: number[] }

export type CrewPriceQuantity = { id: number; unit: string; quantityMilli: number; selectionId: number | null }

export type CrewPriceCrewsInput = { crewContactIds: number[] }

export type CrewPriceQuantitiesInput = { lines: CrewPriceQuantity[] }

export type CrewPriceSeen = { id: number; revision: number }

export type CrewPriceSeenInput = { quotes: CrewPriceSeen[] }

export type CrewPriceUseInput = { revision: number; used: boolean }

export type CrewLinePriceInput = { lineId: number; unitPrice: number; declined: boolean }

export type CrewPriceReplyInput = {
  mode: CrewPriceMode
  lines: CrewLinePriceInput[]
  lumpSum: number
  withMaterials: boolean | null
  validUntil: string
  remark: string
  submit: boolean
  seen: string[]
}

export type WorkOrderLine = { name: string; space: string; unit: string; quantityMilli: number; unitPrice: number; sourceKey: string; changeOrderNumber: number }

export type WorkOrderPayment = '' | 'on_finish' | 'installments'

type WorkOrderContent = {
  mode: CrewPriceMode
  withMaterials: boolean
  startsOn: string
  endsOn: string
  payment: WorkOrderPayment
  payStages?: WorkOrderStage[]
  paymentNote: string
  note: string
}

export type WorkOrderTerms = WorkOrderContent & { lines: WorkOrderLine[]; lumpSum: number }

export type CrewWorkOrder = WorkOrderTerms & {
  id: number
  series: number
  version: number
  total: number
  createdAt: string
  confirmedAt: string | null
  confirmedBy: string
  objection: string
  objectedBy: string
  objectedAt: string | null
  asked?: AnsweredObjection & { before: WorkOrderTerms }
}

export type AnsweredObjection = { objection: string; objectedBy: string; objectedAt: string }

export type CrewWorkOrderInput = WorkOrderTerms & { extra: boolean; basedOn: number }

export type CrewWorkOrderDraft = WorkOrderTerms & { materialsKnown: boolean; quotedAt: string; quoteRemark: string }

export type CrewWorkOrderSkipInput = { sourceKeys: string[] }

export type CrewWorkOrderObjectionInput = { name: string; reason: string }

export type WorkOrderConfirmInput = { name: string }

export type ShareWorkOrderLine = Pick<WorkOrderLine, 'name' | 'space' | 'unit' | 'quantityMilli' | 'unitPrice'>

export type ShareWorkOrderTerms = WorkOrderContent & { total: number; lines: ShareWorkOrderLine[]; confirmedAt: string | null; confirmedBy: string }

export type ShareWorkOrder = ShareWorkOrderTerms & {
  id: number
  extra: boolean
  version: number
  objection: string
  objectedBy: string
  objectedAt: string | null
  before?: ShareWorkOrderTerms
  asked?: AnsweredObjection & { before: ShareWorkOrderTerms }
}

export type DesignStageStepKey = 'meet' | 'estimate' | 'agreement' | 'measure' | 'needs' | 'proposal' | 'choices' | 'quote' | 'sign'

export type DesignStageStepState = 'todo' | 'draft' | 'unsent' | 'asked' | 'waiting' | 'done' | 'passed' | 'skipped'

export type DesignStageStep = { key: DesignStageStepKey; state: DesignStageStepState; on?: string; unsent?: boolean; targetId?: number; skippable?: boolean }

export type DesignStage = { steps: DesignStageStep[]; next?: DesignStageStepKey; intakeAnswered?: boolean; clientTurn?: boolean; building?: boolean; dismissed?: boolean }

export type ClientDesignStage = 'talking' | 'planning' | 'proposal' | 'detailing' | 'quote' | 'revising' | 'signed'

export type DesignStageSkipInput = { step: DesignStageStepKey; skipped: boolean }

export type CrewPayMoment = 'entry' | 'finish' | 'acceptance'

export type WorkOrderStage = { at: CrewPayMoment; percent: number }

export type CrewPayStage = WorkOrderStage & { amount: number }

export type QuoteDiffInstallment = {
  number: number
  name: string
  amount: number
  percent: number
  retentionMonths?: number
  after?: ShareMoneyExpected['after']
  trade?: string
}

export type QuoteInstallmentDiff = {
  added: QuoteDiffInstallment[]
  removed: QuoteDiffInstallment[]
  changed: { before: QuoteDiffInstallment; after: QuoteDiffInstallment; moved?: boolean }[]
  rescaled?: number
}

export type ContractClause = { title: string; body: string }

export type ConstructionContractInput = {
  reviewDays: number
  payDays: number
  delayBasisPoints: number
  delayCapPercent: number
  clientAddress: string
  clauses: ContractClause[]
}

export type ContractParty = { name: string; taxId?: string; phone: string; address?: string }

export type ContractInstallment = {
  name: string
  amount: number
  after: '' | MilestoneTrigger['kind']
  trade: string
  retentionMonths: number
  expectedOn?: string
}

export type ContractAttachment = { kind: FinalKind; title: string; version?: number; count?: number; at: string | null }

export type ContractFacts = {
  studio: ContractParty
  client: ContractParty
  siteAddress: string
  quoteVersion: number
  quoteConfirmedAt: string | null
  quoteTotal: number
  taxRate: number
  signedChanges: number
  total: number
  installments: ContractInstallment[]
  startOn: string
  finishOn: string
  offWeekdays: number[]
  workOnHolidays: boolean
  workHours: string
  warrantyMonths: number
  attachments: ContractAttachment[]
  needsLeft?: NeedLeft[]
}

export type ConstructionContract = ConstructionContractInput & {
  id: number
  caseId: number
  version: number
  status: 'draft' | 'sent' | 'confirmed'
  facts: ContractFacts
  createdAt: string
  updatedAt: string
  sentAt: string | null
  signableFrom: string
  confirmedAt: string | null
  confirmedBy: string
  superseded: boolean
  quoteOutdated: boolean
  shareToken?: string
  quoteToken?: string
  latestId?: number
  lastRemindedAt?: string | null
  remindCount?: number
}

export type ShareConstructionContract = ConstructionContract & { latestVersion: number; latestSigned: boolean; latestToken?: string }

export type FirstMeetingAnswer = { key: string; picked: string[]; value: string; note: string; skipped: boolean }

export type FirstMeetingQuestionInput = { text: string }

export type FirstMeetingRetireInput = { retired: boolean }

export type FirstMeetingFields = { budget: number; areaPing: number; startOn: string; finishOn: string }

export type FirstMeetingApplyInput = FirstMeetingFields & { needs: NeedInput[] }

export type FirstMeetingQuestion = { id: number; text: string; retired: boolean }

export type FirstMeetingIntake = { budget: number; budgetText: string; areaText?: string; houseType: string; finishBy: string; spaces: string; lifestyle: IntakeLifestyle }

export type FirstMeeting = {
  case: FirstMeetingFields & { name: string; siteRules: string }
  answers: FirstMeetingAnswer[]
  ownQuestions: FirstMeetingQuestion[]
  needs: Need[]
  rooms: string[]
  intake: FirstMeetingIntake | null
  photos: FirstMeetingPhoto[]
  done: boolean
  stylesFromPhotos?: boolean
}

export type TransferBillInput = { milestoneId: number; amount: number }

export type TransferBatchInput = {
  amount: number
  paidOn: string
  accountLast5: string
  parts: { reportId: number; amount: number }[]
}

export type TransferBatchDismissal = {
  report: DismissedTransferReport
  names: string[]
  shareToken: string
}

export type ProposalSince = {
  version: number
  answeredAt?: string
  option?: string
  single?: boolean
  comment?: string
  disliked?: number
  addedPhotos?: number
  removedPhotos?: number
  addedColors?: ProposalColor[]
  removedColors?: ProposalColor[]
  addedOptions?: string[]
  removedOptions?: string[]
}

export type CaseCoverInput = { photoId: number | null }

export type CaseCoverChoices = { mode: 'auto' | 'none' | 'picked'; photos: { id: number; takenOn: string }[] }

export type DesignOverview = {
  firstMeeting: { asked: number; settled: number; answered: number; done?: boolean }
  final: FinalDesign
  nextVisit: { startsOn: string; startsAt: string; title: string } | null
  meetings: number
  meetingsWaiting: number
  agreement: { status: DesignAgreement['status']; expired?: boolean } | null
  steps: { total: number; finished: number; nextName?: string; nextOn?: string }
  measuredSpaces: number
  surfaceSpaces: number
  surfaceSpacesUnchosen: number
  spaces: number
  furnishings: { total: number; ready: number; needsStyle: number }
}

export type InspirationInput = { room: string; styles: string[]; note: string; source: string; favourite: boolean }

export type InspirationBatchInput = Omit<InspirationInput, 'favourite'> & { photoIds: number[] }

export type InspirationTagsInput = { ids: number[]; room: string; styles: string[] }

export type InspirationFromPhotoInput = { room: string }

export type InspirationPicksInput = { ids: number[] }

export type Inspiration = InspirationInput & {
  id: number
  createdAt: string
  sourceCaseId?: number
  sourceCaseName?: string
  withoutConsent: boolean
  proposedCases: number
  likedByCases: number
  dislikedByCases: number
}

export type InspirationLibrary = { photos: Inspiration[]; limit: number }

export type InspirationBatchResult = { added: number; duplicate: number }

export type SavedInspiration = { id: number; created: boolean }

export type CaseInspirationPhoto = { photoId: number; inspirationId: number; liked: boolean; disliked: boolean }

export type PlanPinKind = 'outlet' | 'cabinet' | 'selection' | 'punch' | 'photo' | 'note'

export type PlanPinInput = { kind: PlanPinKind; itemId: number; note: string; x: number; y: number }

export type PlanPinChangeInput = { note: string; x: number; y: number }

export type PlanPin = { id: number; number: number; kind: PlanPinKind; itemId?: number; note?: string; x: number; y: number }

export type PlanItem = { kind: PlanPinKind; id: number; space: string; title: string; detail?: string; caution?: string; done?: boolean; options?: number[]; photoId?: number }

export type PlanSpot = { kind: PlanPinKind; itemId: number; groupId: number; pinId: number }

export type PlanDrawing = { documentId: number; groupId: number; title: string; version: number; trades?: string[]; pins: number; unchecked?: boolean }

export type DrawingPlan = PlanDrawing & {
  contentType: string
  image: string
  page: number
  pages?: number
  signed: boolean
  marks: PlanPin[]
  items: PlanItem[]
  elsewhere: PlanSpot[]
  drawings: PlanDrawing[]
  viewers?: PlanViewer[]
}

export type PlanViewer = { trade?: string; pinIds: number[] }

export type PlanSpots = { drawings: PlanDrawing[]; spots: PlanSpot[]; unplaced: number }

export type SharedPlan = { documentId: number; image: string; marks: PlanPin[]; items: PlanItem[] }

export type ScheduleSite = { caseId: number; caseName: string; workCalendar: WorkCalendar; unbooked?: boolean }

export type ProposalInPersonMarkInput = { itemId: number; reaction: ProposalReaction | '' }

export type ProposalInPersonChoiceInput = { optionId: number }

export type QuickRecordInput = {
  key: string
  siteLog: SiteLogInput | null
  expense: ExpenseInput | null
  todo: TodoInput | null
  punchItem: PunchItemInput | null
  spotPhoto?: SpotPhotoInput
  punchRoom?: PunchRoomInput
  punchRecheck?: PunchRecheckInput
  photoDimensions?: PhotoDimensionsInput
  photoItem?: PhotoItemShotInput
  candidate?: SelectionCandidateInput
}

export type QuickRecord = { id: number; addedToLog: boolean; changed: boolean }

export type ExpensePayee = { payee: string; trade: string; times: number }

export type CrewPinChange = {
  change: 'added' | 'moved' | 'relinked' | 'removed'
  pinId: number
  kind: PlanPinKind
  number?: number
  space: string
  title: string
  groupId: number
  documentId: number
  drawing: string
}

export type CrewShiftClash = { caseId: number; caseName: string; days: string[] }

export type CrewShiftVisit = {
  id: number
  trade: string
  crewName: string
  from: CrewDates
  to: CrewDates
  confirmed: boolean
  alongside: boolean
  asked: boolean
  picked: boolean
  clashes: CrewShiftClash[]
  overlaps: string[]
  sundayWork?: boolean
}

export type ShiftedTrade = { trade: string; startsOn: string; endsOn: string; working: boolean }

export type ShiftedAppointment = { id: number; title: string; startsOn: string; startsAt: string; now: ShiftedTrade }

export type ShiftedDelivery = { id: number; item: string; vendor: string; expectedOn: string; daysEarly: number; now: ShiftedTrade }

export type CrewShiftPlan = {
  version: string
  caseId: number
  caseName: string
  workdays: number
  moved: CrewShiftVisit
  later: CrewShiftVisit[]
  appointments: ShiftedAppointment[]
  deliveries: ShiftedDelivery[]
  finishOn: string
  lastEndsOn: string
  workCalendar: WorkCalendar
}

export type CrewShiftInput = {
  startsOn: string
  endsOn: string
  picked: number[]
  version: string
  finishOn: string
  finishReason: string
  reason: string
  visit: CrewAssignmentInput | null
  changeOrderIds?: number[]
}

export type CrewShiftUndoInput = { key: string }

export type ShiftedCrewVisit = CrewAssignment & { shareToken: string; movedFrom: CrewDates }

export type ShiftNotice = {
  caseId: number
  caseName: string
  key: string
  visits: ShiftedCrewVisit[]
  finishChange: FinishChange | null
  appointments: ShiftedAppointment[]
  deliveries: ShiftedDelivery[]
  sent: string[]
  reason: string
  late?: boolean
}

export type ShiftNoticeInput = { key: string; sent: string; done: boolean }

export type FirstMeetingPhoto = { inspirationId: number; reaction: ProposalReaction }

export type FirstMeetingPhotosInput = { photos: FirstMeetingPhoto[]; replace: boolean; stylesLiked: string[]; stylesDisliked: string[]; needs: NeedInput[] }

export type ClientPhotoSource = 'scheme' | 'finished' | 'drawing' | 'upload' | 'site'

export type ClientPhoto = { id: number; source: ClientPhotoSource; label: string; caption?: string }

export type QuoteSample = { space: string; photoId: number; state: 'scheme' | 'agreed' | 'proposed'; name: string; spec?: string }

export type QuoteBook = { photo?: ClientPhoto; samples?: QuoteSample[] }

export type ClientPhotoInput = { photoId?: number | null; documentId?: number }

export type ClientPhotoChoices = {
  mode: CaseCoverChoices['mode']
  shown: ClientPhoto | null
  photos: ClientPhoto[]
  drawings: { documentId: number; title: string; preview: string }[]
  title: string
  words: string
  caseName: string
  clientName: string
}

export type ClientCoverInput = { title: string; words: string; captionPhotoId: number; caption: string }

export type PortfolioPhotoRef = { id: number; casePhotoId: number; inspirationId: number }

export type PortfolioItemInput = { photo: PortfolioPhotoRef; before: PortfolioPhotoRef | null; space: string; cover: boolean; isBefore: boolean }

export type PortfolioWorkInput = { title: string; styles: string[]; areaPing: number; district: string; story: string; items: PortfolioItemInput[]; agreementDraft: PortfolioAgreementInput | null }

export type PortfolioWorkCreateInput = PortfolioWorkInput & { caseId: number }

export type PortfolioAgreedHow = 'line' | 'in_person' | 'phone' | 'written'

export type PortfolioAgreementInput = { agreedBy: string; agreedOn: string; agreedHow: PortfolioAgreedHow | '' }

export type PortfolioOrderInput = { workIds: number[] }

export type PortfolioSendInput = { intakeId: number; label: string; workIds: number[] }

export type PortfolioConsent = { state: 'agreed' | 'unknown' | 'declined' | 'withdrawn'; by?: string; on?: string; how?: PortfolioAgreedHow | 'feedback' | '' }

export type PortfolioItem = { photoId: number; beforePhotoId?: number; space: string; casePhotoId?: number; beforeCasePhotoId?: number; inspirationId?: number; isBefore?: boolean }

export type PortfolioWork = {
  id: number
  title: string
  styles: string[]
  areaPing: number
  district: string
  story: string
  caseId?: number
  caseName?: string
  coverPhotoId: number
  items: PortfolioItem[]
  consent: PortfolioConsent
  published: boolean
  visible: boolean
  updatedAt: string
  agreementDraft?: PortfolioAgreementInput
}

export type PortfolioLink = { id: number; token: string; intakeId?: number; name?: string; workIds: number[]; updatedAt: string; lastOpenedAt: string | null; openCount: number }

export type Portfolio = { works: PortfolioWork[]; limit: number; photoLimit: number; link: PortfolioLink | null; sends: PortfolioLink[] }

export type PortfolioSource = {
  caseId: number
  caseName: string
  consent: PortfolioConsent
  areaPing: number
  district: string
  photos: PairablePhoto[]
  suggested: { casePhotoId: number; beforeCasePhotoId?: number; space: string }[]
  works: { id: number; title: string; visible: boolean }[]
  worth: boolean
}

export type SharedPortfolioWork = {
  id: number
  title: string
  styles: string[]
  areaPing?: number
  district?: string
  story?: string
  coverPhotoId: number
  items: { photoId: number; beforePhotoId?: number; space?: string; isBefore?: boolean }[]
}

export type PortfolioShare = { kind: 'portfolio'; studio?: Studio; logo?: StudioLogo; color?: string; works: SharedPortfolioWork[]; intakeToken?: string }

export type SpotPhotoInput = { spotId: number; name: string; photoId: number; takenOn: string }

export type PhotoSpotInput = { name: string; photoId: number }

export type PhotoSpotNameInput = { name: string }

export type PhotoSpotPhotoInput = { photoId: number }

export type SpotPhoto = { id: number; takenOn: string; stage?: string }

export type SpotPair = { id: number; beforePhotoId: number; afterPhotoId: number }

export type PhotoSpot = { id: number; caseId: number; name: string; photos: SpotPhoto[]; pair: SpotPair | null }

export type AgendaOption = Pick<Selection, 'id' | 'spec' | 'photoIds'> & { note?: string; priceDelta: number | null; chosen?: boolean; clientBuys?: boolean }

export type SelectionInPersonInput = { chosen: boolean }

export type AgendaMinutesInput = { changes: string[] }

export type MeetingSize = { id: number; name: string; size: string }

type MeetingLists = { needs: NeedLine[]; outlets: OutletLine[]; cabinets: CabinetLine[]; lights: LightLine[]; doors: DoorLine[]; aircons: AirconLine[]; sizes: MeetingSize[] }

export type MeetingChanges = { startedAt: string; before: MeetingLists; after: MeetingLists; proposals: { title: string; option: string }[] }

export type SpaceKind = 'room' | 'whole' | 'unplaced'

export type SpaceChoice = SurfaceChoice & { photoIds: number[] }

export type SpaceBoard = {
  proposalId: number
  title: string
  option: string
  decided: boolean
  name: string
  description: string
  colors: ProposalColor[]
  items: ProposalItem[]
}

export type SpaceQuoteLine = { trade: string; name: string; unit: string; quantityMilli: number; unitPrice: number; brandModel: string; amount: number }

export type SpaceSitePhoto = { id: number; takenOn: string; summary: string }

export type SpaceSheet = {
  name: string
  kind: SpaceKind
  names: string[]
  rooms: Measurement[]
  boards: SpaceBoard[]
  needs: Need[]
  surfaces: SurfaceFinish[]
  choices: number[]
  cabinets: Cabinet[]
  outlets: Outlet[]
  lights: Light[]
  doors: Door[]
  aircons: Aircon[]
  items: ClientItem[]
  quoteLines: SpaceQuoteLine[]
  subtotal: number
  punches: PunchItem[]
  spots: PhotoSpot[]
  sitePhotos: SpaceSitePhoto[]
}

export type CaseSpaces = {
  caseName: string
  clientName: string
  archived: boolean
  quote: { id: number; version: number; status: QuoteStatus; changes: number } | null
  choices: SpaceChoice[]
  spaces: SpaceSheet[]
}

export type WeeklyReportText = { words: string; done: string; progress: string; coming: string; asks: string }

export type WeeklyReportPhotoInput = { photoId: number; beforePhotoId: number; caption: string }

export type WeeklyReportInput = WeeklyReportText & { photos: WeeklyReportPhotoInput[] }

export type WeeklyReportReminderInput = { off: boolean }

export type WeeklyReportPhoto = { photoId: number; takenOn: string; beforePhotoId?: number; beforeTakenOn?: string; caption?: string }

export type WeeklyReport = WeeklyReportText & { id: number; weekNo?: number; from: string; to: string; photos: WeeklyReportPhoto[]; sentAt?: string; openedAt?: string }

export type WeeklyPhotoChoice = { photoId: number; takenOn: string; spot?: string; beforePhotoId?: number; beforeTakenOn?: string; saved?: boolean }

export type WeeklyReports = { from: string; to: string; weekNo?: number; off?: boolean; photos: WeeklyPhotoChoice[]; crewPhotos?: WeeklyPhotoChoice[]; draft: WeeklyReport | null; sent: WeeklyReport[] }

export type WeeklyReportState = { due?: boolean; lastSentOn?: string; opened?: boolean }

export type PastExclusion = { text: string; quotes: number }

export type TextLinesDiff = { added: string[]; removed: string[]; changed: { before: string; after: string }[]; moved?: string[] }

export type UsualCrew = { name: string; phone: string; cases: number }

export type DraftTrade = { trade: string; days: number; pastWorks: number; crews: UsualCrew[] }

export type ScheduleDraft = { trades: DraftTrade[] }

export type ScheduleDraftInput = { visits: CrewAssignmentInput[] }

export type ScheduleDraftResult = { key: string; visits: number }

export type SearchAnswer = {
  kind: 'space' | 'trade' | 'quote' | 'payment' | 'progress' | 'history' | 'lookback' | 'move_in' | 'case'
  caseId: number
  caseName: string
  clientName: string
  state: 'running' | 'finished' | 'archived'
  trade?: string
  space?: { sheet: SpaceSheet; choices: SpaceChoice[]; scheduled: boolean }
  visits?: { id: number; trade: string; crewName: string; phone: string; startsOn: string; endsOn: string; done: boolean; confirmed: boolean }[]
  quotes?: { id: number; version: number; status: QuoteStatus; total: number; validUntil: string }[]
  payments?: { id: number; label: string; amount: number; dueOn: string; daysOverdue: number; requested: boolean; transferReported: boolean }[]
  progressToken?: string
  moveIn?: CaseMoveInItem[]
}

export type SearchAnswers = { answers: SearchAnswer[] }

export type PunchMark = { photoId: number; x: number; y: number }

export type PunchRecheck = { note: string; at: string; photoId?: number }

export type PunchRoomInput = { room: string; clear: boolean }

export type PunchRecheckInput = { itemId: number; passed: boolean; note: string; photoIds: number[]; mark?: PunchMark }

export type PunchRoom = { name: string; kind: 'room' | 'whole' | 'unplaced'; itemIds: number[]; clearedAt: string | null; fromDefects?: boolean }

export type CrewBookVisit = Pick<CrewContactAssignment, 'id' | 'caseId' | 'caseName' | 'trade' | 'startsOn' | 'endsOn' | 'confirmed'>

export type CrewBookEntry = { contactId: number; visits: CrewBookVisit[]; unpaid: number; lastCase: string }

export type CrewWorkPhoto = { photoId: number; caseName: string; trade: string; takenOn: string }

export type VisitLeft = { trade: string; crewName?: string; startsOn: string; endsOn: string; reported?: boolean; coming?: boolean }

export type WorkLeft = { notStarted?: boolean; startsOn?: string; quoteUnsigned?: boolean; visits?: VisitLeft[]; trades?: string[] }

export type AcceptanceLink = { token: string; workLeft?: WorkLeft; canClose: boolean }

export type AcceptanceHold = { kind: 'payment_requested' | 'payment_received' | 'handover_signed' | 'settlement_signed'; name?: string; milestoneId?: number }

export type CancelledAcceptance = { id: number; acceptedAt: string; acceptedBy: string; signature: string; reason: string; cancelledAt: string }

export type AcceptanceRecord = { holds: AcceptanceHold[]; cancelled: CancelledAcceptance[]; token?: string }

export type CancelAcceptanceInput = { reason: string }

export type SwapCrew = { id: number; trade: string; crewName: string; startsOn: string; state: 'seen' | 'confirmed' | 'started' | 'done'; token?: string }

export type SelectionSwap = { quantityMilli: number; unit: string; crews: SwapCrew[] }

export type WorkStandardTemplate = WorkStandardList & { example: boolean }

export type PhotoListTemplate = PhotoList & { example: boolean }

export type CareGuideTemplate = CareGuide & { example: boolean }

export type DefectReportStatus = 'open' | 'accepted' | 'declined'

export type DefectReportInput = {
  key: string
  location: string
  description: string
  name: string
  photoIds: number[]
  mark?: PunchItemInput['mark']
}

export type DefectReport = {
  id: number
  caseId: number
  location: string
  description: string
  reporter: string
  status: DefectReportStatus
  reply: string
  punchItemId: number | null
  createdAt: string
  resolvedAt: string | null
  photoIds: number[]
  mark?: PunchItemInput['mark']
  untold?: boolean
}

export type ShareDefectReport = Pick<DefectReport, 'id' | 'location' | 'description' | 'status' | 'createdAt' | 'photoIds' | 'mark'> & { reply?: string }

export type DefectAcceptInput = { id: number; location: string; description: string; trade: string }

export type DefectAcceptancesInput = { items: DefectAcceptInput[] }

export type DefectDeclineInput = { reply: string }

export type CrewWeekState = 'reschedule' | 'changed' | 'unsent' | 'sent' | 'working' | 'confirmed'

export type CrewWeekVisit = CrewDates &
  Pick<CrewAssignment, 'id' | 'caseId' | 'caseName' | 'caseAddress' | 'trade' | 'workHours' | 'offDays' | 'coverHolds'> & {
    state: CrewWeekState
    byPhone?: boolean
    before?: CrewDates
    sentAt: string | null
    seenAt: string | null
    shareToken: string
  }

export type CrewWeekPerson = { key: string; name: string; phone: string; contactId?: number; scheduleToken: string; state: CrewWeekState; sentAt: string | null; visits: CrewWeekVisit[] }

export type CrewWeek = { from: string; to: string; people: CrewWeekPerson[] }

export type CrewWeekLinksInput = { from: string }

export type CrewDatesTold = CrewDates & { id: number }

export type CrewDatesToldInput = { visits: CrewDatesTold[] }

export type CrewDatesUntoldInput = { visitIds: number[]; sentAt: string }

export type CashMove = {
  kind: 'payment' | 'expense' | 'deposit_paid' | 'deposit_refund' | 'client_refund' | 'studio_cost'
  id: number
  on: string
  direction: 'in' | 'out'
  caseId: number
  caseName: string
  label: string
  amount: number
  milestoneId?: number
  studioCost?: StudioCostPayment
}

export type FeaturesInUse = {
  vendors: boolean
  cashFlow: boolean
  yearGoal: boolean
  yearSummary: boolean
  studioCosts: boolean
  payees: boolean
  todoTemplates: boolean
}

export type CashBalance = {
  amount: number
  enteredOn: string
  moneyIn: number
  moneyOut: number
  now: number
  moves: CashMove[]
  check?: 'from_phone' | 'old' | 'many_moves'
  studioCostsIncluded?: StudioCostPayment[]
}

export type CashBalanceInput = { amount: number; fromPhone: boolean }

export type EarlierPins = { known: boolean; marks: PlanPin[]; items: PlanItem[]; changes: CrewPinChange[] }

export type CrewTrack = { jobs: number; kept: number; asked: number; reworks: number; defects: number; failedRechecks: number; lastMemo: string; lastMemoCase: string }

export type CrewJobRecord = {
  id: number
  trade: string
  startsOn: string
  endsOn: string
  reported: boolean
  dates: 'kept' | 'asked' | ''
  rework: boolean
  agreedPay: number | null
  dayRate: number | null
  workerDays: number
  memo: string
}

export type CrewCaseRecord = { caseId: number; caseName: string; jobs: CrewJobRecord[]; defects: number; failedRechecks: number; defectsShared: boolean }

export type CrewRecord = CrewTrack & { cases: CrewCaseRecord[] }

export type CrewMemoInput = { memo: string }

export type CrewMemo = { memo: string }

export type ConfirmedCrewDone = CrewAssignment & { crewMemo: string }

export type StudioCostInput = { name: string; amount: number; day: number; everyMonths: number; fromMonth: string; lastMonth: string }

export type StudioCostMonthInput = { amount: number | null }

export type StudioCostDue = { month: string; on: string; name: string; amount: number; usualAmount: number }

export type StudioCostPayment = StudioCostDue & { costId: number; once?: boolean }

export type StudioCost = StudioCostInput & { id: number; keepsPast: boolean; editFrom: string; months: StudioCostDue[] }

export type StudioCosts = { today: string; monthlyTotal: number; costs: StudioCost[]; savedId?: number }

type PendingCrewDates = CrewDates & { assignmentId: number; trade: string; crewName?: string }

export type CrewRescheduleAsk = PendingCrewDates & { wantsStartsOn: string }

export type UntoldCrewDates = PendingCrewDates & { knownStartsOn: string }

export type LeftoverVisit = CrewDates & {
  id: number
  caseName: string
  trade: string
  crewName: string
  crewPhone: string
  told: CrewDates | null
  calledOffAt: string | null
  toldOffAt: string | null
  seenOffAt: string | null
  shareToken: string
  claimedPay: number
  workerDays: number
}

export type LeftoverVisits = { coming: LeftoverVisit[]; calledOff: LeftoverVisit[] }

export type VisitsCalledOffInput = { visitIds: number[] }

export type DefectAnswersToldInput = { ids: number[] }

export type MaterialOrderAsk = { id: number; askedOn: string }

export type MaterialOrdersAskedInput = { orders: MaterialOrderAsk[] }

export type OpenSelectionToOrder = SelectionToOrder & { caseId: number; caseName: string; due: boolean }

export type UndecidedMaterial = {
  selectionId: number
  caseId: number
  caseName: string
  location: string
  item: string
  trade: string
  crewStartsOn: string
  decideBy: string
  orderBy?: string
  placement?: PlacementKind
  redo: boolean
  due: boolean
}

export type SelectionLink = {
  caseId: number
  caseName: string
  clientName: string
  token: string
  count: number
  decisions: OpenDecision[]
  lastRemindedAt: string | null
}

export type OpenCrewRequest = Pick<CrewRequest, 'id' | 'caseId' | 'trade' | 'requester' | 'item' | 'quantity' | 'neededOn'> & { caseName: string }

export type OpenClientItem = Pick<ClientItem, 'id' | 'caseId' | 'name' | 'quantity' | 'trade' | 'status' | 'neededBy'> & { caseName: string; crewStartsOn: string }

export type SiteMaterials = {
  orders: OpenMaterialOrder[]
  toOrder: OpenSelectionToOrder[]
  undecided: UndecidedMaterial[]
  selectionLinks: SelectionLink[]
  requests: OpenCrewRequest[]
  clientItems: OpenClientItem[]
}

export type StudioPatch = Partial<Studio>

export type VisitAnswer = 'yes' | 'no' | 'other_dates'

export type VisitReply = { answer: VisitAnswer | ''; answerStartsOn: string; answerEndsOn: string; note: string; answeredAt: string | null }

export type VisitAsk = VisitReply & CrewDates & {
  id: number
  contactId: number
  crewName: string
  shareToken: string
  sentAt: string | null
  openedAt: string | null
  toldAt: string | null
  byPhone?: boolean
}

export type StandInCandidate = {
  contactId: number
  name: string
  phone: string
  trades: string[]
  sameTrade: boolean
  busy: CrewBookVisit[]
  lastCase: string
  track?: CrewTrack
  lastPay?: CrewLastPay
  ask?: VisitAsk
}

export type StandInBefore = CrewDates & { name: string; told: boolean; toldAt: string | null; visitId?: number; covers?: boolean; keeps?: CrewDates; claimedPay?: number }

export type StandInFound = { ask: VisitAsk; before: StandInBefore; others: VisitAsk[]; notified: boolean; canUndo: boolean }

export type CrewReport = 'done' | 'labor' | 'claim' | 'request' | 'issue'

export type StandInRest = CrewDates & { keeps?: CrewDates; covers?: boolean }

export type StandIn = {
  visit: CrewAssignment & { calledOffAt?: string }
  district: string
  blocked: boolean
  reported?: CrewReport[]
  rest?: StandInRest
  days?: string[]
  handedTo?: { visitId: number; crewName: string }
  candidates: StandInCandidate[]
  found?: StandInFound
}

export type VisitAsksInput = { crewContactIds: number[] }

export type VisitAnswersSeenInput = { until: string }

export type StandInChoiceInput = { askId: number; contactId: number }

export type StandInPhoneInput = { contactId: number; answer: 'yes' | 'no' | '' }

export type StandInToldInput = { askIds: number[]; before: boolean }

export type VisitAnswerInput = { answer: VisitAnswer; startsOn: string; note: string }

export type VisitAskState = 'open' | 'chosen' | 'filled' | 'changed' | 'off' | 'over'

export type VisitAskSheet = CrewDates & VisitReply & { state: VisitAskState; trade: string; crewName: string; location: string; laterDays?: string[]; bookedDays?: string[] }

export type StandInAnswer = CrewDates & { assignmentId: number; trade: string; crewName: string; answer: VisitAnswer; answerStartsOn?: string }

export type FamilyOpinion = {
  member: string
  selectionId?: number
  proposalId?: number
  optionId?: number
  itemId?: number
  reaction?: ProposalReaction
  comment?: string
  at: string
}

export type SelectionOpinionInput = { member: string; seen: string; liked: number[]; comment: string }

export type ProposalOpinionInput = { member: string; liked: number[]; reactions: ProposalReactionInput[]; comment: string }

export type SharedFamily = { family: FamilyOpinion[] }

export type DimensionLine = { id: string; fromX: number; fromY: number; toX: number; toY: number; lengthCm: number; label: string }

export type PhotoDimensions = { photoId: number; space: string; lines: DimensionLine[]; measurePhoto: boolean }

export type CasePhotoDimensions = { photos: PhotoDimensions[]; sentByOthers: number[] }

export type PhotoDimensionsInput = PhotoDimensions & { removed: string[] }

export type PhotoDimensionsCopyInput = { fromPhotoId: number }

export type CrewBankAccount = { bankCode: string; bankName: string; accountNo: string; holder: string }

export type PayeeDoubts = { nameOnly?: boolean; namesakes?: boolean }

export type PayoutPayee = PayeeDoubts & { key: string; name: string; contactId?: number; bankAccount: CrewBankAccount | null; items: Payable[] }

export type Payout = PayeeDoubts & {
  id: number
  name: string
  contactId?: number
  bankAccount: CrewBankAccount | null
  items: Payable[]
  total: number
  changed?: boolean
  byCash?: boolean
  paidOn: string
  paidAt: string | null
  toldAt: string | null
}

export type PendingCrewClaim = { id: number; caseId: number; caseName: string; crewAssignmentId: number; trade: string; payee: string; amount: number; person: string; personName: string; caseArchived?: boolean }

export type PayoutBoard = { today: string; weekEnd: string; payees: PayoutPayee[]; payouts: Payout[]; pendingClaims: PendingCrewClaim[]; cashNow: number | null }

export type PayoutExpense = { id: number; amount: number }

export type PayoutsInput = { expenses: PayoutExpense[] }

export type PayoutPaidInput = { paidOn: string; byCash: boolean }

export type PayoutsFinishInput = { ids: number[]; noNotice: boolean }
export type SiteWallVisit = { id: number; startsOn: string; endsOn: string; done: boolean }

export type SiteWallTrade = {
  trade: string
  visits: SiteWallVisit[]
  standards: string[]
  outlets: CrewOutletLine[]
  cabinets: CrewCabinetLine[]
  lights: CrewLightLine[]
  doors: CrewDoorLine[]
  aircons: CrewAirconLine[]
  outletsOpen: boolean
  cabinetsOpen: boolean
  lightsOpen: boolean
  doorsOpen: boolean
  airconsOpen: boolean
  standardsHeld?: number
  plans?: SharedPlan[]
}

export type SiteWallHours = { workHours: string; workCalendar: WorkCalendar; trades: SiteWallTrade[] }

export type ShareSiteWall = SiteWallHours & { ended: boolean }

export type SiteWallPrivacy = 'code' | 'client' | 'phone' | 'money'

export type SiteWallNote = { text: string; private?: SiteWallPrivacy }

export type SiteWallLink = { token: string; stopped: boolean }

export type SiteWallDesk = SiteWallHours & {
  case: Case
  studio: Pick<Studio, 'name' | 'phone' | 'lineId'>
  notes: SiteWallNote[]
  drawings: { id: number; title: string; version: number }[]
  link: SiteWallLink
}

export type HabitInstallment = { name: string; sharePermille: number; atPermille: number | null; retentionMonths: number }

export type CaseHabits = {
  costPercent: number
  costCases: number
  weeks: number
  weekCases: number
  installments: HabitInstallment[]
  installmentCases: number
  materialPermille: number
  crewPaid: number[]
  materialPaid: number[]
  paidCases: number
}

export type WorkloadStage = 'lead' | 'design' | 'build' | 'finished'

export type WorkloadOffer = { basis: 'quote' | 'estimate' | 'budget'; total: number; cost?: number; installments: { name: string; amount: number; retentionMonths: number }[] }

export type WorkloadRow = {
  kind: LeadKind
  id: number
  name: string
  stage: WorkloadStage
  designFrom?: string
  designTo?: string
  buildFrom?: string
  buildTo?: string
  finishMonth?: string
  offer?: WorkloadOffer
}

export type Workload = { today: string; rows: WorkloadRow[]; habits: CaseHabits }
export type LaterItemUse = { kind: 'quote' | 'change_order'; id: number; number: number; caseId: number; caseName: string }
export type LaterItem = { key: string; item: LineItem; amount: number; taxRate: number; postponedAt: string; used?: LaterItemUse }
export type LaterItems = { items: LaterItem[]; earlier: { caseId: number; caseName: string; items: LaterItem[] }[] }
export type LaterItemInput = { key: string; left: number; item: LineItem }
export type LaterItemsInput = { batch: string; taxRate: number; items: LaterItemInput[] }
export type NextQuoteTerms = {
  terms: string
  from?: { quoteId: number; caseId: number; caseName: string; version: number; status: QuoteStatus }
}
export type SiteVisitCrew = { id: number; trade: string; crewName: string; entersOn: string; standards: string[] }
export type SiteVisitPhotoItem = { id: number; name: string; takenToday?: boolean }
export type SiteVisitPhotos = { assignmentId: number; trade: string; coveredBy: { trade: string; entersOn: string } | null; items: SiteVisitPhotoItem[] }
export type SiteVisitSpot = { id: number; name: string; lastTakenOn: string; due: boolean; newTrade?: string }
export type SiteVisitDefect = { id: number; location: string; description: string }
export type SiteVisitQuestion = { id: number; trade: string; crewName: string; description: string; waiting: boolean; answered?: boolean; fixTrade?: string; fixState?: CrewFixState }
export type SiteVisitMeasure = { space: string; gaps: { of: 'window' | 'door' | 'ceiling'; side: 'width' | 'height' }[] }
export type SiteVisitItem = { id: number; name: string; gaps: ClientItemSizeGap[] }
export type SiteVisitTodo = { id: number; title: string; dueOn: string; done: boolean }
export type SiteVisit = {
  caseName: string
  archived?: boolean
  sample?: boolean
  day: string
  crews: SiteVisitCrew[]
  photos: SiteVisitPhotos[]
  spots: SiteVisitSpot[]
  defects: SiteVisitDefect[]
  issues: SiteVisitQuestion[]
  measures: SiteVisitMeasure[]
  items: SiteVisitItem[]
  todos: SiteVisitTodo[]
  photoIdeas?: SiteVisitPhotoIdeas[]
  progress?: { trades: string[]; takenToday?: boolean }
  newCase?: { measuredSpaces: number; questionsLeft: number; met: boolean }
}
export type SiteVisitPhotoIdeas = { trade: string; chosen?: boolean; items: { name: string; takenToday?: boolean }[] }
export type PhotoItemShotInput = { itemId: number; photoId: number; trade?: string; name?: string }
export type BorrowedPlaceInput = { vendor: string; returnOn: string; caseId: number; selectionId: number; materialId: number }
export type BorrowedPieceInput = { name: string; photoId: number }
export type BorrowedSamplesInput = BorrowedPlaceInput & { samples: BorrowedPieceInput[] }
export type BorrowedSampleInput = BorrowedPlaceInput & BorrowedPieceInput
export type ProblemReport = {
  id: number
  page: string
  title: string
  note: string
  screen: string
  device: string
  hasPhoto: boolean
  createdAt: string
  resolvedAt: string | null
}

export type ProblemResolvedInput = { resolved: boolean }

export type BorrowedReturnInput = { ids: number[]; returned: boolean }
export type BorrowedExtendInput = { ids: number[]; returnOn: string }
export type BorrowedSample = BorrowedSampleInput & { id: number; borrowedOn: string; caseName: string; selectionName: string; materialName: string; returnedAt: string | null }
export type BorrowedSamples = { samples: BorrowedSample[]; vendors: string[] }
export type BorrowedDue = { vendor: string; count: number; returnOn: string }
export type VendorSummary = {
  name: string
  names: string[]
  supplier: boolean
  unpaid: number
  owed: number
  cases: number
  orders: number
  ticked: number
  started: boolean
  paidSum: number
}
export type VendorMonth = { today: string; month: string; vendors: VendorSummary[] }
export type VendorAsk = { what: string; amount: number; on: string }
export type VendorLine = {
  expenseId: number
  caseId: number
  caseName: string
  site: string
  payee: string
  trade: string
  item: string
  amount: number
  spentOn: string
  paidOn: string
  expectedPayOn: string
  fromOrder: boolean
  ticked: boolean
  vendorAmount: number | null
}
export type VendorOrder = {
  id: number
  caseId: number
  caseName: string
  site: string
  vendor: string
  trade: string
  item: string
  note: string
  orderedOn: string
  expectedOn: string
  arrivedOn: string
}
export type VendorPayMethod = 'transfer' | 'cash' | 'cheque'
export type PaidVendorCheck = { id: number; total: number; count: number; method: VendorPayMethod; paidOn: string }
export type VendorStatement = {
  today: string
  month: string
  vendor: string
  names: string[]
  bankAccount: CrewBankAccount | null
  total: number | null
  asks: VendorAsk[]
  lines: VendorLine[]
  orders: VendorOrder[]
  paid: PaidVendorCheck[]
}
export type VendorCheckLineInput = { expenseId: number; ticked: boolean; vendorAmount: number | null }
export type VendorCheckInput = { vendor: string; month: string; total: number | null; lines: VendorCheckLineInput[]; asks: VendorAsk[] }
export type VendorCheckPayInput = { vendor: string; month: string; total: number; paidOn: string; method: VendorPayMethod; expenses: PayoutExpense[] }
export type PhoneAgreementKind = 'date' | 'price' | 'method' | 'other'
export type PhoneAgreement = { id: number; kind: PhoneAgreementKind; text: string; crewName: string; agreedAt: string; toldAt: string | null }
export type PhoneAgreementVisit = CrewDates & { id: number; caseId: number; caseName: string; trade: string; unconfirmed?: boolean }
export type PlacedPhoneAgreement = PhoneAgreement & { caseId: number; caseName: string; visit: PhoneAgreementVisit | null }
export type PhoneAgreementPlace = { visitId: number; contactId: number }
export type PhoneAgreementDraft = PhoneAgreementPlace & { crewName: string; visits: PhoneAgreementVisit[] }
export type PhoneAgreementInput = PhoneAgreementPlace & { kind: PhoneAgreementKind; text: string }
export type PhoneConfirmationInput = { confirmed: boolean }

export type ClientLimitInput = { limit: number; asBudget: boolean }

export type SelectionSeen = { vendor: string; price: number; unit: string }
export type SelectionSeenInput = SelectionSeen & { spec: string }
export type SelectionCandidateInput = SelectionSeenInput & { location: string; item: string; photoIds: number[]; chosen: boolean }
export type ShowroomItem = { location: string; item: string; stop: string }
export type ShowroomTrip = { day: string; stops: string[]; items: ShowroomItem[] }
export type ShowroomSample = { vendor: string; name: string; returnOn: string }
export type Showroom = { caseName: string; clientName: string; archived?: boolean; day: string; trip: ShowroomTrip | null; selections: Selection[]; ordered: OrderedSelection[]; vendors: string[]; samples: ShowroomSample[] }
export type LaborReceiptMark = { id: number; returned: boolean }
export type LaborReceiptChoice = { expenseId: number; caseId: number; caseName: string; trade: string; note: string; amount: number; advance: boolean; laborReceipt: LaborReceiptMark | null }
export type LaborReceiptLine = { expenseId: number; amount: number; work: string }
export type LaborReceiptInput = { name: string; lines: LaborReceiptLine[]; withholding: number | null; supplement: number | null }
export type LaborReceipt = LaborReceiptInput & { id: number; paidOn: string; total: number; returnedAt: string | null; changed: boolean }
export type LaborReceiptDesk = { studio: Studio; name: string; paidOn: string; choices: LaborReceiptChoice[]; receipt: LaborReceipt | null; nameOnly?: boolean }
export type YearEndLaborReceipt = { receiptId: number; payee: string; paidOn: string; count: number; amount: number }
export type KeyKind = 'door' | 'mailbox' | 'fob' | 'card' | 'remote' | 'other'
export type KeyHolder = { kind: 'me' | 'crew' | 'office' | 'lockbox' | 'client'; name: string }
export type KeyHolding = { holder: KeyHolder; quantity: number; since: string; collect: boolean }
export type KeyMove = { id: number; quantity: number; from: KeyHolder | { kind: ''; name: '' }; to: KeyHolder | { kind: ''; name: '' }; movedAt: string }
export type CaseKeyDetails = { kind: KeyKind; quantity: number; note: string }
export type CaseKey = CaseKeyDetails & { id: number; holdings: KeyHolding[]; moves: KeyMove[]; handovers?: KeyHandover[] }
export type CaseKeyInput = CaseKeyDetails & { holder: KeyHolder }
export type KeyMoveInput = { quantity: number; from: KeyHolder; to: KeyHolder }
export type KeysToCollect = { holder: KeyHolder; names: string[]; quantity: number }
export type MoveInItem = {
  key: string
  name: string
  why?: string
  on?: string
  arranged?: boolean
  unconfirmed?: boolean
  byFinish?: boolean
  after?: { trade: string; endsOn: string }
  bookBy?: string
  bookWhy?: string
  was?: string
  earlier?: { name: string; by: string }[]
}
export type CaseMoveInItem = MoveInItem & { waiting?: string[]; hidden?: boolean; fixed?: boolean; estimateOn?: string; own?: boolean }
export type CaseMoveIn = { shown: boolean; items: CaseMoveInItem[]; arrangements: CaseMoveInArrangement[]; progressToken: string }
export type MoveInShownInput = { shown: boolean }
export type MoveInItemInput = { name: string; on: string; hidden: boolean }

export type DrawingSheetKind = 'demolition' | 'partition' | 'outlets' | 'aircon' | 'lights' | 'tiles' | 'woodwork' | 'cabinets' | 'kitchen' | 'paint'
export type DrawingSetSheet = {
  kind: DrawingSheetKind
  name: string
  state: 'missing' | 'ready' | 'listed' | 'skipped'
  trades: string[]
  need: { assignmentId: number; trade: string; startsOn: string } | null
  drawings: { groupId: number; title: string; crew?: 'opened' | 'sent' }[]
  listed?: number
}
export type DrawingSet = { sheets: DrawingSetSheet[]; hasTrades: boolean; reminderOff?: boolean }
export type DrawingSheetInput = { kind: DrawingSheetKind; skipped: boolean }
export type DrawingPickInput = { kind: DrawingSheetKind; groupId: number; is: boolean }
export type WrapUpSite = { caseId: number; caseName: string; log: SiteLog | null; photoIds: number[] }
export type WrapUpAgreement = PlacedPhoneAgreement & { datesSettled: boolean }
export type WrapUpDelivery = MaterialOrder & { caseName: string }
export type DayWrapUp = { day: string; sites: WrapUpSite[]; agreements: WrapUpAgreement[]; deliveries: WrapUpDelivery[]; missingDrawings: WrapUpMissingDrawings[]; unseenChanges: WrapUpUnseenChange[]; payNotices: PayNotice[]; leaves: WrapUpLeave[] | null; crewFixes?: WrapUpCrewFix[] }
export type CrewPricePastedLine = { lineId: number; name: string; spec: string; space: string; unit: string; quantityMilli: number; pricedQuantityMilli: number; unitPrice: number; declined: boolean }

export type CrewPricePasteInput = {
  requestId: number
  trade: string
  location: string
  crewContactId: number
  crewName: string
  mode: CrewPriceMode
  lumpSum: number
  withMaterials: boolean | null
  remark: string
  sourceText: string
  lines: CrewPricePastedLine[]
}
export type PriceCheckItem = { id: number; price: number; cost: number }
export type PriceCheckInput = { items: PriceCheckItem[] }

export type RepriceLine = { position: number; name: string; price: number; newPrice: number; cost: number; newCost: number }
export type RepriceQuote = { quoteId: number; lines: RepriceLine[] }
export type RepriceQuotesInput = { quotes: RepriceQuote[] }
export type DrawingReminderInput = { off: boolean }
export type WrapUpMissingDrawings = { caseId: number; caseName: string; trades: string[]; names: string[] }
export type WrapUpUnseenChange = { caseId: number; caseName: string; assignmentId: number; trade: string; crewName: string; drawings: string[]; sections: UnseenCrewChange['sections'] }
export type OrderedSelection = { selectionId: number; orderedFrom?: string; arrived?: boolean }
export type SelectionsAskedInput = { selectionIds: number[] }

export type FurnishingState = 'idea' | 'unasked' | 'choosing' | 'again' | 'to_order' | 'ordered' | 'arrived' | 'crew' | 'to_buy' | 'bought' | 'delivered' | 'kept'
export type FurnishingRef = { space: string; name: string; selectionId?: number; itemId?: number }
export type FurnishingsAddInput = { space: string; names: string[]; clientBuys: boolean }
export type FurnishingInput = FurnishingRef & { clientBuys: boolean; budget: number }
export type Furnishing = FurnishingRef & {
  state: FurnishingState
  clientBuys: boolean
  quantity?: number
  photoId?: number
  spec: string
  size?: string
  options?: number
  price: { min: number; max: number; unpriced?: number } | null
  budget: number
  overBudget?: { spec: string; by: number }[]
  light?: { quantity: number; watts?: number; kelvin?: number; model?: string }
  orderId?: number
  on?: string
  orderBy?: string
  decideBy?: string
  expectedOn?: string
  neededBy?: string
  late?: boolean
  overdue?: boolean
  blocks?: boolean
}
export type FurnishingRoom = { name: string; items: Furnishing[] }
export type FurnishingPlacement = { on: string; name: string; fixed?: boolean; estimateOn?: string; unconfirmed?: boolean; waiting?: string[]; shown?: boolean; hidden?: boolean }
export type CaseFurnishings = {
  caseName: string
  clientName: string
  archived?: boolean
  placement: FurnishingPlacement
  rooms: FurnishingRoom[]
  lamps: { space: string; name: string; quantity: number }[]
  others: { location: string; item: string; selectionIds: number[] }[]
  spaces: string[]
}
export type KeyHandover = { id: number; quantity: number; from: KeyHolder; to: KeyHolder; preparedAt: string }
export type KeyAmount = { id: number; quantity: number }
export type KeyHandoverInput = { from: KeyHolder; to: KeyHolder; keys: KeyAmount[] }
export type KeyHandoverIDs = { ids: number[] }
export type LeftOutItem = { trade: string; name: string; space: string; how: 'later' | 'drop'; left: number; line: string; pending: boolean }

export type CatalogAdjustment = { id: number; adjustedAt: string; items: number; prices: boolean; costs: boolean }
export type UndoneCatalogAdjustment = { restored: CatalogPriceChange[]; kept: string[] }

export type PlacementKind = 'furniture' | 'curtain_install'

export type SameDayPayments = { payOn: string; count: number; total: number; nameOnly?: boolean }
export type HandbookAudience = 'client' | 'crew'
export type HandbookPart = 'photos' | 'materials' | 'cabinets' | 'doors' | 'aircons' | 'lights' | 'outlets' | 'furnishings' | 'sizes'
export type HandbookChoices = { hiddenParts: HandbookPart[]; hiddenRooms: string[]; withOpen: boolean; withNeeds?: boolean }
export type HandbookChoicesInput = HandbookChoices & { audience: HandbookAudience }
export type HandbookIssueInput = { content: string }
export type Handbook = Record<HandbookAudience, HandbookChoices> & { coverPhotoId?: number; version: number; content: string; issuedOn: string }

export type DoorInput = {
  space: string
  kind: string
  place: string
  quantity: number
  widthCm: number | null
  heightCm: number | null
  opening: string
  swing: string
  finish: string
  lock: string
  stopper: string
  note: string
}

export type DoorsInput = { doors: DoorInput[] }

export type DoorAdditionInput = Pick<DoorInput, 'space' | 'place'>

export type ConfirmDoorsInput = {
  name: string
  seen: string
  notes: ListNoteInput[]
  added: DoorAdditionInput[]
}

export type AskDoorsChangeInput = ConfirmDoorsInput & { message: string }

export type DoorLine = DoorInput & { id: number; clientNote: string; addedByClient: boolean }

export type Door = DoorLine & { needsReview: boolean; createdAt: string }

export type Doorway = { space: string; widthCm: number; heightCm: number; count: number }

export type DoorList = {
  doors: Door[]
  doorways: Doorway[]
  awaiting: boolean
  unsent?: boolean
  sentLines?: DoorLine[]
  ask?: ListAsk<DoorLine>
  confirmations: ListConfirmation<DoorLine>[]
  shareToken: string
  sentAt: string | null
  rooms: string[]
}

export type ClientDoors = ClientList<DoorLine>

export type CrewDoorLine = DoorInput & { id: number; checking?: boolean }

export type ShareCrewDoors = {
  lines: CrewDoorLine[]
  confirmedAt: string | null
  version?: number
  revising?: boolean
}
export type PayNotice = { name: string; paidOn: string; byCash?: boolean; total: number; items: Payable[] }
export type PayNoticeState = 'waiting' | 'told' | 'notNeeded'
export type PayNoticesInput = { expenseIds: number[]; state: PayNoticeState }

export type LandingKind = 'selection' | 'cabinet' | 'outlet' | 'light' | 'door' | 'aircon' | 'item' | 'wish' | 'drawing'

export type NeedLandingInput = { kind: LandingKind; id: number; space: string; name: string }

export type LandingThing = NeedLandingInput & { facts: string[]; furnishing?: boolean }

export type NeedLanding = {
  id: number
  needId: number
  kind: LandingKind
  targetId: number
  space: string
  name: string
  facts: string[]
  gone?: boolean
  was?: string[]
  now?: string[]
  furnishing?: boolean
}

export type NeedLeft = { id: number; space: string; text: string; lost?: boolean }

export type AirconInput = {
  space: string
  kind: string
  place: string
  quantity: number
  coolingW: number | null
  outdoor: string
  drain: string
  power: string
  alsoCools: string
  westSun: boolean
  topFloor: boolean
  note: string
}

export type AirconsInput = { aircons: AirconInput[] }

export type AirconAdditionInput = Pick<AirconInput, 'space' | 'place'>

export type ConfirmAirconsInput = {
  name: string
  seen: string
  notes: ListNoteInput[]
  added: AirconAdditionInput[]
}

export type AskAirconsChangeInput = ConfirmAirconsInput & { message: string }

export type AirconLine = AirconInput & { id: number; clientNote: string; addedByClient: boolean }

export type Aircon = AirconLine & { needsReview: boolean; createdAt: string }

export type AirconArea = { space: string; areaCm2: number; heightCm: number }

export type AirconCircuit = { space: string; quantity: number }

export type AirconList = {
  aircons: Aircon[]
  areas: AirconArea[]
  circuits: AirconCircuit[]
  wiringListed: boolean
  awaiting: boolean
  unsent?: boolean
  sentLines?: AirconLine[]
  ask?: ListAsk<AirconLine>
  confirmations: ListConfirmation<AirconLine>[]
  shareToken: string
  sentAt: string | null
  rooms: string[]
}

export type ClientAircons = ClientList<AirconLine>

export type CrewAirconLine = AirconInput & { id: number; checking?: boolean }

export type ShareCrewAircons = {
  lines: CrewAirconLine[]
  confirmedAt: string | null
  version?: number
  revising?: boolean
}

export type ShareTakeOver = {
  afterTrade: string
  lines: string[]
  seen: string
  answer?: { by: string; at: string; reported: boolean; withdrawn: boolean; outcome?: TakeOverOutcome; fixTrade?: string }
}

export type TakeOverOutcome = 'fix_reported' | 'fixed' | 'handled'

export type TakeOverInput = CrewIssueInput & { fine: boolean; seen: string }

export type CrewTakeOver = {
  afterTrade: string
  lines: string[]
  by: string
  at: string
  fine: boolean
  issueId?: number
  withdrawn?: boolean
  outcome?: TakeOverOutcome
  fixTrade?: string
}

export type NeighborNoticeNoise = { trade: string; on: boolean; days: number }
export type NeighborNoticeWords = { place: string | null; contactName: string | null; contactPhone: string | null }
export type NeighborNoticeInput = NeighborNoticeWords & { noise: NeighborNoticeNoise[] }
export type NeighborNoticeGivenInput = { key: string; kept: boolean }
export type NoticeGap = 'schedule' | 'over' | 'hours' | 'hoursPrivate' | 'contact'
export type NoticeChange = 'period' | 'hours' | 'noisy'
export type NoisyTrade = { key: string; trade: string; workDays: number; on: boolean; days: number; ranges: { from: string; to: string }[]; dates: string[] }
export type NeighborNotice = {
  key: string
  ended: boolean
  missing: NoticeGap[]
  from: string
  to: string
  workHours: string
  workCalendar: WorkCalendar
  noise: NoisyTrade[]
  sundayTrades: string[]
  place: string
  places: string[]
  contactName: string
  contactPhone: string
  given?: { on: string; from: string; to: string; changes: NoticeChange[] }
}

export type DayRange = { startsOn: string; endsOn: string }

export type AwayPeriodInput = DayRange & { note: string }

export type AwayPeriod = AwayPeriodInput & { id: number }

export type AwaySentInput = { person: string }

export type AwaySent = { person: string; sentAt: string }

export type AwayCrew = { assignmentId: number; caseId: number; caseName: string; trade: string; crewName: string; from: string; to: string }

export type AwayAppointment = { id: number; caseId: number; intakeId?: number; caseName: string; clientName: string; startsOn: string; startsAt: string; title: string; moving?: boolean }

export type AwayInstallment = { milestoneId: number; caseId: number; caseName: string; clientName: string; name: string; amount: number; on: string; ready: boolean }

export type AwayDelivery = { orderId: number; caseId: number; caseName: string; item: string; vendor: string; on: string }

export type AwayFollowUp = { kind: 'todo' | 'design' | 'payment' | 'deposit' | 'warranty'; id: number; caseId: number; caseName: string; title: string; on: string }

export type AwayPlan = AwayPeriod & {
  crews: AwayCrew[]
  appointments: AwayAppointment[]
  installments: AwayInstallment[]
  deliveries: AwayDelivery[]
  followUps: AwayFollowUp[]
  otherClients: AwayClient[]
  sent: AwaySent[]
}

export type CabinetHolds = 'clothes' | 'hanging' | 'folded' | 'shoes' | 'books' | 'bedding' | 'appliances' | 'other'

export type BelongingKey = 'adultHanging' | 'adultFolded' | 'childHanging' | 'childFolded' | 'elderHanging' | 'elderFolded' | 'shoes' | 'books' | 'bedding' | 'appliances'

export type Belongings = Partial<Record<BelongingKey, number>>

export type BelongingsInput = { amounts: Belongings }

export type CabinetHoldsInput = { id: number; holds: CabinetHolds }

export type CabinetsHoldInput = { cabinets: CabinetHoldsInput[] }

export type StorageCheck = {
  caseName: string
  answers: FirstMeetingAnswer[]
  intake: IntakeLifestyle | null
  amounts: Belongings
  cabinets: Cabinet[]
  needs: Need[]
  rooms: string[]
}
export type DesignBoardGroup = 'holds_up' | 'designer' | 'client'

export type DesignBoardDeadline = { kind: 'design_step' | 'decide' | 'order' | 'start'; on: string; name?: string }

export type DesignBoardHoldUp = { kind: 'building' | 'design' | 'decide' | 'order'; startOn?: string; readyOn?: string; orderBy?: string; name?: string; trade?: string; scheduled?: boolean }

export type DesignBoardEntry = {
  case: Case
  group: DesignBoardGroup
  waitingFor: 'client' | 'designer'
  days: number
  idle?: boolean
  signed?: boolean
  lead?: Lead
  stage?: DesignStage
  waiting?: CaseClientTodo
  waitingCount?: number
  unsent?: CaseClientTodo
  leftOpen?: { kind: 'outlets' | 'lights' | 'cabinets' | 'doors' | 'aircons'; undecided: number }[]
  startOn?: string
  deadline?: DesignBoardDeadline
  holdUp?: DesignBoardHoldUp
}

export type DesignBoard = { cases: DesignBoardEntry[] }
export type YearGoalInput = { amount: number }

export type YearCaseUnsure = 'few_expenses' | 'no_costs' | 'no_finish' | 'no_acceptance' | 'no_quote'

export type YearCase = { caseId: number; caseName: string; completed: boolean; on: string; profit: number; atMost: boolean; costsIncomplete?: boolean; unsure?: YearCaseUnsure }

export type YearGoal = {
  year: string
  today: string
  goal: number
  issuesInvoices: boolean
  earned: number
  byYearEnd: number
  studioCostsPaid: number
  studioCostsAhead: number
  newCaseWeeks: number
  newCaseFinishOn: string
  designFees: { received: number; asked: number; unasked: number }
  done: YearCase[]
  inHand: YearCase[]
  nextYear: YearCase[]
  unsure: YearCase[]
  usual: { profit: number; cases: number; finished: boolean }
  usualFrom?: UsualCaseSource[]
}

export type UsualCaseSource = { caseId: number; caseName: string; acceptedOn: string; completed: boolean; earned: number; designFees: number; atMost: boolean; costsIncomplete?: boolean }

export type SiteLeave = { by: string; at: string; last: boolean }

export type VisitLeave = SiteLeave & { workOn: string; lines: string[] }

export type ShareLeave = { lines: string[]; lastLines: string[]; seen: string; alone?: boolean; answer?: SiteLeave }

export type LeaveInput = { name: string; last: boolean; seen: string }

export type WrapUpLeave = { caseId: number; crew: string; at: string; last: boolean }
export type MoveInArrangement = { key: string; name: string; why?: string; by: string; doneOn?: string; doneFor?: string; clientItems?: string[] }
export type CaseMoveInArrangement = MoveInArrangement & { hidden?: boolean; leftOut?: 'scheduled' | 'unlisted' | 'deposit'; own?: boolean; daysBefore?: number; suggested?: number }
export type ArrangementInput = { name: string; daysBefore: number | null; hidden: boolean }
export type ArrangementDoneInput = { key: string; done: boolean; movingOn: string }
export type PayablePerson = PayeeDoubts & { key: string; name: string }
export type CrewFixState = 'unsent' | 'waiting' | 'reported' | 'done'
export type CrewFixer = { assignmentId: number; trade: string; crewName: string; startsOn: string; endsOn: string }
export type CrewIssueFix = { assignmentId: number; trade: string; crewName: string; state: CrewFixState; note: string; askedAt: string; sentAt: string | null; reportedAt: string | null; doneAt: string | null; neededOn?: string }
export type CrewFixWait = { issueId: number; assignmentId: number; trade: string; crewName?: string; forTrade: string; state: CrewFixState; sentOn?: string; neededOn?: string }
export type WrapUpCrewFix = CrewFixWait & { caseId: number; caseName: string; description: string; hasPhotos: boolean }
export type CrewFixInput = { assignmentId: number }

export type AwayClient = { caseId: number; caseName: string; clientName: string }
