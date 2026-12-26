import { clientLimitInput } from './pageInputs.ts'
import type { ClientLimitInput } from './types.ts'
import { request } from './request.ts'

export const saveClientLimit = (caseId: number, input: ClientLimitInput) => request<ClientLimitInput>('PUT', `/cases/${caseId}/client-limit`, clientLimitInput(input))
