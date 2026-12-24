export const quickDraftPrefix = 'quickDraft:'
export const lastCaseKey = 'quickLastCase'

export function quickDraftKeys(): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(quickDraftPrefix))
  } catch {
    return []
  }
}
