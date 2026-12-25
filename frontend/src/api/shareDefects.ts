import { request } from './client.ts'
import { defectReportInput } from './inputs.ts'
import type { DefectReportInput, ShareView } from './types.ts'

const reports = (token: string) => `/share/${encodeURIComponent(token)}/defect-reports`

export const shareDefectsApi = {
  report: (token: string, input: DefectReportInput) => request<ShareView>('POST', reports(token), defectReportInput(input)),
  withdraw: (token: string, id: number) => request<ShareView>('POST', `${reports(token)}/${id}/withdraw`),
}
