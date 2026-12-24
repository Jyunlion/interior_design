import { request } from './client.ts'
import { clientCoverInput, clientPhotoInput } from './inputs.ts'
import type { ClientCoverInput, ClientPhotoChoices, ClientPhotoInput } from './types.ts'

export const clientPhotoApi = {
  choices: (caseId: number) => request<ClientPhotoChoices>('GET', `/cases/${caseId}/client-photo`),
  show: (caseId: number, input: ClientPhotoInput) => request<ClientPhotoChoices>('PUT', `/cases/${caseId}/client-photo`, clientPhotoInput(input)),
  write: (caseId: number, input: ClientCoverInput) => request<ClientPhotoChoices>('PUT', `/cases/${caseId}/client-cover`, clientCoverInput(input)),
}
