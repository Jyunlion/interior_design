import { phoneAgreementInput, phoneConfirmationInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { CrewAssignment, PhoneAgreementDraft, PhoneAgreementInput, PhoneAgreementPlace, PlacedPhoneAgreement } from './types.ts'

export const phoneAgreementsApi = {
  draft: ({ visitId, contactId }: PhoneAgreementPlace) => request<PhoneAgreementDraft>('GET', `/phone-agreements/draft?${visitId ? `visit=${visitId}` : `contact=${contactId}`}`),
  record: (input: PhoneAgreementInput) => request<PlacedPhoneAgreement>('POST', '/phone-agreements', phoneAgreementInput(input)),
  confirm: (visitId: number, confirmed: boolean) => request<CrewAssignment>('PUT', `/schedule/${visitId}/phone-confirmation`, phoneConfirmationInput({ confirmed })),
  told: (id: number) => request<void>('POST', `/phone-agreements/${id}/told`),
  untold: (id: number) => request<void>('DELETE', `/phone-agreements/${id}/told`),
  remove: (id: number) => request<void>('DELETE', `/phone-agreements/${id}`),
}
