import { request } from './request.ts'
import type { DayWrapUp } from './types.ts'

export const wrapUpApi = {
  get: () => request<DayWrapUp>('GET', '/day-wrap-up'),
}
