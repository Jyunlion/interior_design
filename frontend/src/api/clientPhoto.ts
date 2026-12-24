import { request } from './client.ts'
import { clientPhotoInput } from './inputs.ts'
import type { ClientPhotoChoices, ClientPhotoInput } from './types.ts'

export const clientPhotoApi = {
  choices: (caseId: number) => request<ClientPhotoChoices>('GET', `/cases/${caseId}/client-photo`),
  show: (caseId: number, input: ClientPhotoInput) => request<ClientPhotoChoices>('PUT', `/cases/${caseId}/client-photo`, clientPhotoInput(input)),
}
