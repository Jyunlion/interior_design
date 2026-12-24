import { load, store } from './localDrafts.ts'

function declinedNeedsKey(caseId: number): string {
  return `declinedNeeds:${caseId}`
}

export function loadDeclinedNeeds(caseId: number): string[] {
  const saved = load<{ sourceKeys: string[] }>(declinedNeedsKey(caseId), (v) => Array.isArray(v.sourceKeys) && v.sourceKeys.every((key) => typeof key === 'string'))
  return saved?.sourceKeys ?? []
}

export function saveDeclinedNeeds(caseId: number, sourceKeys: string[]): void {
  store(declinedNeedsKey(caseId), { sourceKeys })
}
