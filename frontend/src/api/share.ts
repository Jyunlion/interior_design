import type { ArrangementDoneInput, AskDoorsChangeInput, ConfirmDoorsInput, AskAirconsChangeInput, ConfirmAirconsInput, AgreedDesign, CrewStatementShare, CrewScheduleShare, ProposalReplyInput, RepairInput, ShareView, ShareClosing, ShareTodosLeft, ClientRequestInput, DrawingViewInput, InvoiceInfoInput, ClientIntakeShare, TransferReportInput, AppointmentReplyInput, ClientTodoDoneInput, ClientItemStatus, ClientFeedbackInput, SelectionAnswers, SelectionTakeBackInput, ProposalOpinionInput, SelectionOpinionInput, SharedFamily, AskNeedsChangeInput, ConfirmNeedsInput, AskOutletsChangeInput, ConfirmOutletsInput, AskCabinetsChangeInput, ConfirmCabinetsInput, AskLightsChangeInput, ConfirmLightsInput, ClientItemSizeReplyInput, SeenDesignDate } from './types.ts'
import { postOnce, request } from './request.ts'
import { shareDocumentUrl } from './shareUrls.ts'
import { invoiceInfoInput } from './inputs.ts'
import { arrangementDoneInput, repairInput, clientRequestInput, transferReportInput, appointmentReplyInput, clientTodoDoneInput, clientItemStatusInput, clientItemSizeReplyInput, clientFeedbackInput, proposalReplyInput, selectionReplyInput, selectionTakeBackInput, designDatesSeenInput, drawingViewInput, confirmDoorsInput, askDoorsChangeInput, confirmAirconsInput, askAirconsChangeInput, confirmNeedsInput, askNeedsChangeInput, confirmOutletsInput, askOutletsChangeInput, confirmCabinetsInput, askCabinetsChangeInput, selectionOpinionInput, proposalOpinionInput, confirmLightsInput, askLightsChangeInput } from './shareInputs.ts'

export const shareApi = {
  submitInvoiceInfo: (token: string, input: InvoiceInfoInput) =>
    request<ShareView>('PUT', `/share/${encodeURIComponent(token)}/invoice-info`, invoiceInfoInput(input)),
  replyProposal: (token: string, input: ProposalReplyInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/proposal-reply`, proposalReplyInput(input)),
  replyAppointment: (token: string, id: number, input: AppointmentReplyInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/appointments/${id}/reply`, appointmentReplyInput(input)),
  completeClientTodo: (token: string, id: number, input: ClientTodoDoneInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/todos/${id}/done`, clientTodoDoneInput(input)),
  markClientItem: (token: string, id: number, status: ClientItemStatus) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/client-items/${id}/status`, clientItemStatusInput({ status })),
  markArrangement: (token: string, input: ArrangementDoneInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/move-in-arrangements`, arrangementDoneInput(input)),
  submitFeedback: (token: string, input: ClientFeedbackInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/feedback`, clientFeedbackInput(input)),
  markHandoverReceived: (token: string, id: number, received: boolean, seen: string[] = []) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/handover-items/${id}/received`, { received, seen }),
  getShare: (token: string) => request<ShareView | CrewStatementShare | CrewScheduleShare | ClientIntakeShare>('GET', `/share/${encodeURIComponent(token)}`),
  getShareTodosLeft: (token: string) => request<ShareTodosLeft>('GET', `/share/${encodeURIComponent(token)}/todos`),
  getShareFinal: (token: string) => request<AgreedDesign>('GET', `/share/${encodeURIComponent(token)}/final`),
  getShareClosing: (token: string) => request<ShareClosing>('GET', `/share/${encodeURIComponent(token)}/closing`),
  confirmShare: (token: string, name: string, extra: { signature?: string; seen?: string[] } = {}) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/confirm`, { name, ...extra }),
  canOpenDocument: (token: string) =>
    fetch(shareDocumentUrl(token), { method: 'HEAD' }).then(
      (response) => response.ok,
      () => false,
    ),
  confirmDrawingView: (token: string, input: DrawingViewInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/drawing-views`, drawingViewInput(input)),
  answerSelections: (token: string, name: string, answers: SelectionAnswers) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/confirm`, { name, ...answers, replies: answers.replies.map(selectionReplyInput) }),
  takeBackSelection: (token: string, selectionId: number, input: SelectionTakeBackInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/selections/${selectionId}/take-back`, selectionTakeBackInput(input)),
  saveSelectionOpinion: (token: string, input: SelectionOpinionInput) =>
    request<SharedFamily>('POST', `/share/${encodeURIComponent(token)}/selection-opinion`, selectionOpinionInput(input)),
  saveProposalOpinion: (token: string, input: ProposalOpinionInput) =>
    request<SharedFamily>('POST', `/share/${encodeURIComponent(token)}/proposal-opinion`, proposalOpinionInput(input)),
  uploadSharePhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/photos`, form)
  },
  reportRepair: (token: string, input: RepairInput, key: string) =>
    postOnce<ShareView>(key, `/share/${encodeURIComponent(token)}/repairs`, repairInput(input)),
  submitClientRequest: (token: string, input: ClientRequestInput, key: string) =>
    postOnce<ShareView>(key, `/share/${encodeURIComponent(token)}/requests`, clientRequestInput(input)),
  uploadTransferPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/transfer-photos`, form)
  },
  reportTransfer: (token: string, input: TransferReportInput, key: string) =>
    postOnce<ShareView>(key, `/share/${encodeURIComponent(token)}/transfer`, transferReportInput(input)),
  rejectShare: (token: string, name: string, reason: string) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/reject`, { name, reason }),
  confirmNeeds: (token: string, input: ConfirmNeedsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/needs-confirm`, confirmNeedsInput(input)),
  askNeedsChange: (token: string, input: AskNeedsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/needs-ask-change`, askNeedsChangeInput(input)),
  confirmOutlets: (token: string, input: ConfirmOutletsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/outlets-confirm`, confirmOutletsInput(input)),
  askOutletsChange: (token: string, input: AskOutletsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/outlets-ask-change`, askOutletsChangeInput(input)),
  confirmCabinets: (token: string, input: ConfirmCabinetsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/cabinets-confirm`, confirmCabinetsInput(input)),
  askCabinetsChange: (token: string, input: AskCabinetsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/cabinets-ask-change`, askCabinetsChangeInput(input)),
  confirmLights: (token: string, input: ConfirmLightsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/lights-confirm`, confirmLightsInput(input)),
  confirmDoors: (token: string, input: ConfirmDoorsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/doors-confirm`, confirmDoorsInput(input)),
  confirmAircons: (token: string, input: ConfirmAirconsInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/aircons-confirm`, confirmAirconsInput(input)),
  askLightsChange: (token: string, input: AskLightsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/lights-ask-change`, askLightsChangeInput(input)),
  askDoorsChange: (token: string, input: AskDoorsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/doors-ask-change`, askDoorsChangeInput(input)),
  askAirconsChange: (token: string, input: AskAirconsChangeInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/aircons-ask-change`, askAirconsChangeInput(input)),
  replyItemSize: (token: string, id: number, input: ClientItemSizeReplyInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/client-items/${id}/size`, clientItemSizeReplyInput(input)),
  acknowledgeDesignDates: (token: string, dates: SeenDesignDate[]) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/design-dates-seen`, designDatesSeenInput({ dates })),
}
