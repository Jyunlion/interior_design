import { proposalInPersonChoiceInput, proposalInPersonMarkInput } from './pageInputs.ts'
import type { Proposal, ProposalInPersonChoiceInput, ProposalInPersonMarkInput } from './types.ts'
import { request } from './request.ts'

export const inPersonApi = {
  mark: (id: number, input: ProposalInPersonMarkInput) => request<Proposal>('POST', `/proposals/${id}/in-person-mark`, proposalInPersonMarkInput(input)),
  choose: (id: number, input: ProposalInPersonChoiceInput) => request<Proposal>('POST', `/proposals/${id}/in-person-choice`, proposalInPersonChoiceInput(input)),
}
