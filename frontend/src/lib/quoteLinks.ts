export function quotePath(quoteId: number, caseId: number): string {
  return `/quotes/${quoteId}?case=${caseId}`
}

export function quoteCaseHint(value: string | null): number | null {
  const caseId = Number(value)
  return value && Number.isSafeInteger(caseId) && caseId > 0 ? caseId : null
}

export function backToQuote(path: string, quoteId: number): string {
  return `${path}?quote=${quoteId}`
}

export function quoteBackPath(params: URLSearchParams, caseId: number): string | null {
  const quoteId = quoteCaseHint(params.get('quote'))
  return quoteId ? quotePath(quoteId, caseId) : null
}

export function listSheetPath(quoteId: number, caseId: number, sheetParam: string): string {
  return `${quotePath(quoteId, caseId)}&${sheetParam}=1`
}
