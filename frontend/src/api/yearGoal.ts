import { yearGoalInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { YearGoal, YearGoalInput } from './types.ts'

export const yearGoalApi = {
  get: () => request<YearGoal>('GET', '/year-goal'),
  save: (input: YearGoalInput) => request<YearGoal>('PUT', '/year-goal', yearGoalInput(input)),
}
