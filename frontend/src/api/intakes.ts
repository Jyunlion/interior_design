import { newCaseInput } from './inputs.ts'
import type { Case, NewCaseInput, ClientIntake, ClientIntakeCreateInput, ClientIntakeInput, ClientIntakeShare, IntakeMeetingInput } from './types.ts'
import { request } from './request.ts'
import { clientIntakeCreateInput, clientIntakeInput, intakeMeetingInput } from './shareInputs.ts'

export const intakeApi = {
  list: () => request<ClientIntake[]>('GET', '/client-intakes'),
  get: (id: number) => request<ClientIntake>('GET', `/client-intakes/${id}`),
  create: (input: ClientIntakeCreateInput) => request<ClientIntake>('POST', '/client-intakes', clientIntakeCreateInput(input)),
  update: (id: number, input: ClientIntakeCreateInput) => request<ClientIntake>('PUT', `/client-intakes/${id}`, clientIntakeCreateInput(input)),
  disable: (id: number) => request<ClientIntake>('POST', `/client-intakes/${id}/disable`),
  enable: (id: number) => request<ClientIntake>('POST', `/client-intakes/${id}/enable`),
  recordReminder: (id: number) => request<ClientIntake>('POST', `/client-intakes/${id}/reminded`),
  setMeeting: (id: number, input: IntakeMeetingInput) => request<ClientIntake>('PUT', `/client-intakes/${id}/meeting`, intakeMeetingInput(input)),
  createCase: (id: number, input: NewCaseInput) => request<Case>('POST', `/client-intakes/${id}/case`, newCaseInput(input)),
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
