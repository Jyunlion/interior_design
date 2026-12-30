import type { AskDoorsChangeInput, ConfirmDoorsInput, DoorAdditionInput, AskAirconsChangeInput, ConfirmAirconsInput, AirconAdditionInput, AppointmentReplyInput, AskCabinetsChangeInput, AskLightsChangeInput, AskNeedsChangeInput, AskOutletsChangeInput, CabinetAdditionInput, ClientFeedbackInput, ClientIntakeCreateInput, ClientIntakeInput, ClientItemSizeReplyInput, ClientItemStatusInput, ClientRequestInput, ClientTodoDoneInput, ConfirmCabinetsInput, ConfirmLightsInput, ConfirmNeedsInput, ConfirmOutletsInput, CrewChangesSeenInput, CrewClaimInput, CrewDoneInput, CrewIssueInput, CrewLaborReportInput, CrewLeftoverInput, CrewLinePriceInput, CrewPayAckInput, CrewPriceReplyInput, CrewRequestInput, CrewRescheduleInput, CrewReworkDoneInput, CrewScheduleLaborInput, CrewStatementReplyInput, CrewWorkOrderObjectionInput, DefectReportInput, DesignDatesSeenInput, DrawingViewInput, IntakeLifestyle, IntakeMeetingInput, LightAdditionInput, ListNoteInput, NeedAdditionInput, OutletAdditionInput, ProposalOpinionInput, ProposalReactionInput, ProposalReplyInput, PunchFixInput, RepairInput, SeenDesignDate, SelectionOpinionInput, SelectionReplyInput, SelectionTakeBackInput, TransferReportInput, VisitAnswerInput, WorkOrderConfirmInput, TakeOverInput, LeaveInput, ArrangementDoneInput } from './types.ts'
import { only } from './inputs.ts'

export const repairInput = only<RepairInput>({ location: true, description: true, name: true, photoIds: true })
export const crewDoneInput = only<CrewDoneInput>({ name: true, note: true, photoIds: true, unfinishedItemKeys: true, handoffNote: true, handoffPhotoIds: true, photosMissingReason: true })
export const crewRescheduleInput = only<CrewRescheduleInput>({ name: true, startsOn: true, endsOn: true, reason: true })
export const clientRequestInput = only<ClientRequestInput>({ location: true, description: true, name: true, photoIds: true, selectionId: true })
export const crewLeftoverInput = only<CrewLeftoverInput>({ name: true, note: true, photoIds: true, itemKeys: true })
export const transferReportInput = only<TransferReportInput>({ amount: true, transferredOn: true, accountLast5: true, note: true, photoIds: true, bills: true })
export const crewStatementReplyInput = only<CrewStatementReplyInput>({ status: true, note: true, name: true, seen: true })
export const punchFixInput = only<PunchFixInput>({ name: true, note: true, photoIds: true })
export const crewRequestInput = only<CrewRequestInput>({ name: true, item: true, quantity: true, neededOn: true, photoIds: true })
export const appointmentReplyInput = only<AppointmentReplyInput>({ name: true, status: true, startsOn: true, startsAt: true, message: true, seen: true })
export const crewClaimInput = only<CrewClaimInput>({ name: true, amount: true, description: true, photoIds: true, resubmittedFrom: true })
export const clientIntakeCreateInput = only<ClientIntakeCreateInput>({ label: true, note: true })
const intakeLifestyle = only<IntakeLifestyle>({ rooms: true, adults: true, children: true, elders: true, pets: true, cooking: true, storage: true, keepItems: true, keepNote: true, stylesLiked: true, stylesDisliked: true, styleNote: true })
const clientIntakeFields = only<ClientIntakeInput>({ contactName: true, phone: true, address: true, areaPing: true, areaText: true, budget: true, budgetText: true, houseType: true, spaces: true, finishBy: true, lifestyle: true, photoIds: true, referencePhotoIds: true })
export const clientIntakeInput = (input: ClientIntakeInput) => clientIntakeFields({ ...input, lifestyle: intakeLifestyle(input.lifestyle) })
export const intakeMeetingInput = only<IntakeMeetingInput>({ meetingOn: true, meetingAt: true })
export const clientTodoDoneInput = only<ClientTodoDoneInput>({ name: true, reply: true, photoIds: true })
export const crewPayAckInput = only<CrewPayAckInput>({ name: true, amount: true, perDay: true })
export const crewLaborReportInput = only<CrewLaborReportInput>({ name: true, workOn: true, workers: true, note: true })
export const clientItemStatusInput = only<ClientItemStatusInput>({ status: true })
export const clientItemSizeReplyInput = only<ClientItemSizeReplyInput>({ plan: true, brandModel: true, widthMm: true, depthMm: true, heightMm: true, voltage: true, photoIds: true, seen: true })
export const clientFeedbackInput = only<ClientFeedbackInput>({ rating: true, comment: true, displayName: true, consentPhotos: true, consentQuote: true })
export const crewScheduleLaborInput = only<CrewScheduleLaborInput>({ name: true, workers: true })
export const crewReworkDoneInput = only<CrewReworkDoneInput>({ name: true, note: true, photoIds: true })
const proposalReactionInput = only<ProposalReactionInput>({ itemId: true, reaction: true })
const proposalReplyFields = only<ProposalReplyInput>({ name: true, optionId: true, asksChange: true, comment: true, reactions: true })
export const proposalReplyInput = (input: ProposalReplyInput) => proposalReplyFields({ ...input, reactions: input.reactions.map(proposalReactionInput) })
export const crewIssueInput = only<CrewIssueInput>({ name: true, description: true, waiting: true, photoIds: true, extraAmount: true })
export const selectionReplyInput = only<SelectionReplyInput>({ selectionId: true, none: true, comment: true })
export const selectionTakeBackInput = only<SelectionTakeBackInput>({ name: true })
const seenDesignDate = only<SeenDesignDate>({ stepId: true, dueOn: true })
const designDatesSeenFields = only<DesignDatesSeenInput>({ dates: true })
export const designDatesSeenInput = (input: DesignDatesSeenInput) => designDatesSeenFields({ dates: input.dates.map(seenDesignDate) })
export const drawingViewInput = only<DrawingViewInput>({ name: true, documentId: true })
const listNoteInput = only<ListNoteInput>({ id: true, note: true })
const needAdditionInput = only<NeedAdditionInput>({ space: true, text: true, priority: true })
const confirmNeedsFields = only<ConfirmNeedsInput>({ name: true, seen: true, notes: true, added: true })

export const confirmNeedsInput = (input: ConfirmNeedsInput) =>
  confirmNeedsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(needAdditionInput) })

const askNeedsChangeFields = only<AskNeedsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })

export const askNeedsChangeInput = (input: AskNeedsChangeInput) =>
  askNeedsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(needAdditionInput) })

export const crewChangesSeenInput = only<CrewChangesSeenInput>({ seen: true })
const outletAdditionInput = only<OutletAdditionInput>({ space: true, purpose: true })
const confirmOutletsFields = only<ConfirmOutletsInput>({ name: true, seen: true, notes: true, added: true })

export const confirmOutletsInput = (input: ConfirmOutletsInput) =>
  confirmOutletsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(outletAdditionInput) })

const askOutletsChangeFields = only<AskOutletsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })

export const askOutletsChangeInput = (input: AskOutletsChangeInput) =>
  askOutletsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(outletAdditionInput) })

const cabinetAdditionInput = only<CabinetAdditionInput>({ space: true, name: true })
const confirmCabinetsFields = only<ConfirmCabinetsInput>({ name: true, seen: true, notes: true, added: true })

export const confirmCabinetsInput = (input: ConfirmCabinetsInput) =>
  confirmCabinetsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(cabinetAdditionInput) })

const askCabinetsChangeFields = only<AskCabinetsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })

export const askCabinetsChangeInput = (input: AskCabinetsChangeInput) =>
  askCabinetsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(cabinetAdditionInput) })

const crewLinePriceInput = only<CrewLinePriceInput>({ lineId: true, unitPrice: true, declined: true })
const crewPriceReplyFields = only<CrewPriceReplyInput>({ mode: true, lines: true, lumpSum: true, withMaterials: true, validUntil: true, remark: true, submit: true, seen: true })
export const crewPriceReplyInput = (input: CrewPriceReplyInput) => crewPriceReplyFields({ ...input, lines: input.lines.map(crewLinePriceInput) })
export const crewWorkOrderObjectionInput = only<CrewWorkOrderObjectionInput>({ name: true, reason: true })
export const workOrderConfirmInput = only<WorkOrderConfirmInput>({ name: true })
export const defectReportInput = only<DefectReportInput>({ key: true, location: true, description: true, name: true, photoIds: true, mark: true })
export const visitAnswerInput = only<VisitAnswerInput>({ answer: true, startsOn: true, note: true })
export const selectionOpinionInput = only<SelectionOpinionInput>({ member: true, seen: true, liked: true, comment: true })
const proposalOpinionFields = only<ProposalOpinionInput>({ member: true, liked: true, reactions: true, comment: true })
export const proposalOpinionInput = (input: ProposalOpinionInput) => proposalOpinionFields({ ...input, reactions: input.reactions.map(proposalReactionInput) })
const lightAdditionInput = only<LightAdditionInput>({ space: true, purpose: true })
const confirmLightsFields = only<ConfirmLightsInput>({ name: true, seen: true, notes: true, added: true })

export const confirmLightsInput = (input: ConfirmLightsInput) =>
  confirmLightsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(lightAdditionInput) })

const askLightsChangeFields = only<AskLightsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })

export const askLightsChangeInput = (input: AskLightsChangeInput) =>
  askLightsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(lightAdditionInput) })

const doorAdditionInput = only<DoorAdditionInput>({ space: true, place: true })
const confirmDoorsFields = only<ConfirmDoorsInput>({ name: true, seen: true, notes: true, added: true })

export const confirmDoorsInput = (input: ConfirmDoorsInput) =>
  confirmDoorsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(doorAdditionInput) })

const askDoorsChangeFields = only<AskDoorsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })

export const askDoorsChangeInput = (input: AskDoorsChangeInput) =>
  askDoorsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(doorAdditionInput) })

const airconAdditionInput = only<AirconAdditionInput>({ space: true, place: true })
const confirmAirconsFields = only<ConfirmAirconsInput>({ name: true, seen: true, notes: true, added: true })

export const confirmAirconsInput = (input: ConfirmAirconsInput) =>
  confirmAirconsFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(airconAdditionInput) })

const askAirconsChangeFields = only<AskAirconsChangeInput>({ message: true, name: true, seen: true, notes: true, added: true })

export const askAirconsChangeInput = (input: AskAirconsChangeInput) =>
  askAirconsChangeFields({ ...input, notes: input.notes.map(listNoteInput), added: input.added.map(airconAdditionInput) })
export const takeOverInput = only<TakeOverInput>({ name: true, description: true, waiting: true, photoIds: true, extraAmount: true, fine: true, seen: true })
export const leaveInput = only<LeaveInput>({ name: true, last: true, seen: true })
export const arrangementDoneInput = only<ArrangementDoneInput>({ key: true, done: true, movingOn: true })
