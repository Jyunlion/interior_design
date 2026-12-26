import { vendorCheckInput, vendorCheckPayInput } from './pageInputs.ts'
import type { VendorCheckInput, VendorCheckPayInput, VendorMonth, VendorStatement } from './types.ts'
import { request } from './request.ts'

export const vendorChecksApi = {
  month: (month: string) => request<VendorMonth>('GET', `/vendor-checks?month=${month}`),
  statement: (month: string, vendor: string) => request<VendorStatement>('GET', `/vendor-checks/statement?month=${month}&vendor=${encodeURIComponent(vendor)}`),
  save: (input: VendorCheckInput) => request<void>('PUT', '/vendor-checks', vendorCheckInput(input)),
  pay: (input: VendorCheckPayInput) => request<VendorStatement>('POST', '/vendor-checks/paid', vendorCheckPayInput(input)),
  undo: (id: number) => request<VendorStatement>('POST', `/vendor-checks/${id}/undo`),
}
