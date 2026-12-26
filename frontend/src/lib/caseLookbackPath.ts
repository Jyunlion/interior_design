export const lookbackName = '結案檢討'

export function caseLookbackPath(caseId: number): string {
  return `/cases/${caseId}/lookback`
}
