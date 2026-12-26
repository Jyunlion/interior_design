import { request } from './client.ts'
import type { Workload } from './types.ts'

export const workloadApi = {
  load: () => request<Workload>('GET', '/workload'),
}
