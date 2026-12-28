import type { ClientCoverInput, ClientPhotoChoices, ClientPhotoInput } from './types.ts'
import { request } from './request.ts'
import { clientPhotoInput, clientCoverInput } from './pageInputs.ts'

export const clientPhotoApi = {
  choices: (caseId: number) => request<ClientPhotoChoices>('GET', `/cases/${caseId}/client-photo`),
  show: (caseId: number, input: ClientPhotoInput) => request<ClientPhotoChoices>('PUT', `/cases/${caseId}/client-photo`, clientPhotoInput(input)),
  write: (caseId: number, input: ClientCoverInput) => request<ClientPhotoChoices>('PUT', `/cases/${caseId}/client-cover`, clientCoverInput(input)),
}
