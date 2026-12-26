import type { DefectReportInput, ShareView } from './types.ts'
import { request } from './request.ts'
import { defectReportInput } from './shareInputs.ts'

const reports = (token: string) => `/share/${encodeURIComponent(token)}/defect-reports`

export const shareDefectsApi = {
  report: (token: string, input: DefectReportInput) => request<ShareView>('POST', reports(token), defectReportInput(input)),
  withdraw: (token: string, id: number) => request<ShareView>('POST', `${reports(token)}/${id}/withdraw`),
}
