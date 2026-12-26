import type { Workload } from './types.ts'
import { request } from './request.ts'

export const workloadApi = {
  load: () => request<Workload>('GET', '/workload'),
}
