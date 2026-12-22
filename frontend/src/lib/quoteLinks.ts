export function quotePath(quoteId: number, caseId: number): string {
  return `/quotes/${quoteId}?case=${caseId}`
}

export function quoteCaseHint(value: string | null): number | null {
  const caseId = Number(value)
  return value && Number.isSafeInteger(caseId) && caseId > 0 ? caseId : null
}

export const outletSheetParam = 'outlets'

export function outletSheetPath(quoteId: number, caseId: number): string {
  return `${quotePath(quoteId, caseId)}&${outletSheetParam}=1`
}
