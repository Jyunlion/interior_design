import { useSyncExternalStore } from 'react'

const zoomed = 1.2

function subscribe(changed: () => void): () => void {
  window.visualViewport?.addEventListener('resize', changed)
  return () => window.visualViewport?.removeEventListener('resize', changed)
}

export function useZoomedIn(): boolean {
  return useSyncExternalStore(subscribe, () => (window.visualViewport?.scale ?? 1) > zoomed)
}
