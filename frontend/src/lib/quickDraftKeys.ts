import { useSyncExternalStore } from 'react'

export const quickDraftPrefix = 'quickDraft:'
export const lastCaseKey = 'quickLastCase'

const changed = 'quick-drafts'

export function quickDraftKeys(): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(quickDraftPrefix))
  } catch {
    return []
  }
}

export function announceDrafts(): void {
  window.dispatchEvent(new Event(changed))
}

export function onDraftsChanged(listener: () => void): () => void {
  const events = [changed, 'storage']
  events.forEach((name) => window.addEventListener(name, listener))
  return () => events.forEach((name) => window.removeEventListener(name, listener))
}

export function useUnsavedCount(): number {
  return useSyncExternalStore(onDraftsChanged, () => quickDraftKeys().length)
}
