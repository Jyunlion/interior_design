import type { FinalDesign, DesignSchedule, DesignStepInput, DesignStepUpdateInput } from './types.ts'
import { request } from './request.ts'
import { designStepsStartInput, designStepInput, designStepUpdateInput, designStepsDoneInput, designStepSkipInput } from './pageInputs.ts'

export const finalDesignApi = {
  get: (caseId: number) => request<FinalDesign>('GET', `/cases/${caseId}/final-design`),
}

export const designStepsApi = {
  start: (caseId: number, startOn: string) => request<DesignSchedule>('POST', `/cases/${caseId}/design-steps/defaults`, designStepsStartInput({ startOn })),
  add: (caseId: number, input: DesignStepInput) => request<DesignSchedule>('POST', `/cases/${caseId}/design-steps`, designStepInput(input)),
  setDone: (caseId: number, stepIds: number[], done: boolean) =>
    request<DesignSchedule>('POST', `/cases/${caseId}/design-steps/done`, designStepsDoneInput({ stepIds, done })),
  update: (id: number, input: DesignStepUpdateInput) => request<DesignSchedule>('PUT', `/design-steps/${id}`, designStepUpdateInput(input)),
  skip: (id: number, skipped: boolean) => request<DesignSchedule>('POST', `/design-steps/${id}/skip`, designStepSkipInput({ skipped })),
  remove: (id: number) => request<DesignSchedule>('DELETE', `/design-steps/${id}`),
}
