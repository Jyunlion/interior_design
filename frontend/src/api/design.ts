import type { CaseDocument, MeetingInput, MeetingNote, DesignAgreement, DesignAgreementInput, Proposal, ProposalInput, ProposalSelection, ProposalSelectionsInput, DocumentTradesInput, DocumentUpload, DrawingReview, DrawingReviewInput, DrawingReviewTodosInput } from './types.ts'
import { request } from './request.ts'
import { documentTradesInput, meetingInput, drawingReviewInput, drawingReviewTodosInput, proposalSelectionsInput, proposalInput, designAgreementInput } from './pageInputs.ts'

export const designApi = {
  createMeeting: (caseId: number, input: MeetingInput) => request<MeetingNote>('POST', `/cases/${caseId}/meetings`, meetingInput(input)),
  updateMeeting: (id: number, input: MeetingInput) => request<MeetingNote>('PUT', `/meetings/${id}`, meetingInput(input)),
  deleteMeeting: (id: number) => request<void>('DELETE', `/meetings/${id}`),
  sendMeeting: (id: number) => request<MeetingNote>('POST', `/meetings/${id}/send`),
  createProposal: (caseId: number, input: ProposalInput) => request<Proposal>('POST', `/cases/${caseId}/proposals`, proposalInput(input)),
  getProposal: (id: number) => request<Proposal>('GET', `/proposals/${id}`),
  updateProposal: (id: number, input: ProposalInput) => request<Proposal>('PUT', `/proposals/${id}`, proposalInput(input)),
  deleteProposal: (id: number) => request<void>('DELETE', `/proposals/${id}`),
  sendProposal: (id: number) => request<Proposal>('POST', `/proposals/${id}/send`),
  reviseProposal: (id: number) => request<Proposal>('POST', `/proposals/${id}/revise`),
  listProposalSelections: (id: number) => request<ProposalSelection[]>('GET', `/proposals/${id}/selections`),
  createProposalSelections: (id: number, input: ProposalSelectionsInput) => request<ProposalSelection[]>('POST', `/proposals/${id}/selections`, proposalSelectionsInput(input)),
  startDesignAgreement: (caseId: number) => request<DesignAgreement>('POST', `/cases/${caseId}/design-agreements`),
  getDesignAgreement: (id: number) => request<DesignAgreement>('GET', `/design-agreements/${id}`),
  updateDesignAgreement: (id: number, input: DesignAgreementInput) =>
    request<DesignAgreement>('PUT', `/design-agreements/${id}`, designAgreementInput(input)),
  deleteDesignAgreement: (id: number) => request<void>('DELETE', `/design-agreements/${id}`),
  sendDesignAgreement: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/send`),
  withdrawDesignAgreement: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/withdraw`),
  stopDesignAgreement: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/stop`),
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
  deleteDocument: (id: number) => request<void>('DELETE', `/documents/${id}`),
  reviewDrawing: (id: number, input: DrawingReviewInput) => request<DrawingReview>('POST', `/documents/${id}/review`, drawingReviewInput(input)),
  addDrawingReviewTodos: (id: number, input: DrawingReviewTodosInput) => request<DrawingReview>('POST', `/documents/${id}/review/todos`, drawingReviewTodosInput(input)),
  documentLink: (id: number) => request<{ token: string }>('POST', `/documents/${id}/link`),
  requestDocumentApproval: (id: number) => request<{ token: string }>('POST', `/documents/${id}/approval`),
}
