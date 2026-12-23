export function quotePath(quoteId: number, caseId: number): string {
  return `/quotes/${quoteId}?case=${caseId}`
}

export function quoteCaseHint(value: string | null): number | null {
  const caseId = Number(value)
  return value && Number.isSafeInteger(caseId) && caseId > 0 ? caseId : null
}

export function listSheetPath(quoteId: number, caseId: number, sheetParam: string): string {
  return `${quotePath(quoteId, caseId)}&${sheetParam}=1`
}
