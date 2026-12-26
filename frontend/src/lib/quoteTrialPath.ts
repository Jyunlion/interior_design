export function quoteTrialPath(quoteId: number, caseId: number, trade = ''): string {
  return `/quotes/${quoteId}/trial?case=${caseId}${trade && `&trade=${encodeURIComponent(trade)}`}`
}
