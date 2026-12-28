export const fullExportUrl = '/api/export'
export const latestAutoBackupUrl = '/api/backups/latest'

export function ledgerExportUrl(month: string): string {
  return `/api/ledger.csv?month=${encodeURIComponent(month)}`
}

export function acceptedMarginsExportUrl(month: string): string {
  return `/api/reports/accepted-margins.csv?month=${encodeURIComponent(month)}`
}

export function taxPeriodExportUrl(period: string): string {
  return `/api/reports/tax-period.csv?period=${encodeURIComponent(period)}`
}

export function caseExportUrl(caseId: number): string {
  return `/api/cases/${caseId}/export`
}

export function quoteXlsxUrl(quoteId: number): string {
  return `/api/quotes/${quoteId}/quote.xlsx`
}

export function changeOrderXlsxUrl(orderId: number): string {
  return `/api/change-orders/${orderId}/change-order.xlsx`
}

export function casePhotosUrl(caseId: number): string {
  return `/api/cases/${caseId}/photos.zip`
}

export function annualSummaryExportUrl(year: string): string {
  return `/api/reports/annual.csv?year=${encodeURIComponent(year)}`
}

export function payeeAnnualExportUrl(year: string): string {
  return `/api/reports/payees.csv?year=${encodeURIComponent(year)}`
}
