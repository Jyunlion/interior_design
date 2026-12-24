import { useSyncExternalStore } from 'react'

const wideQuery = '(min-width: 1024px)'

function wideMedia(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(wideQuery) : null
}

export function isWideScreen(): boolean {
  return wideMedia()?.matches ?? false
}

function onWidthChange(listener: () => void): () => void {
  const media = wideMedia()
  media?.addEventListener?.('change', listener)
  return () => media?.removeEventListener?.('change', listener)
}

export function useWideScreen(): boolean {
  return useSyncExternalStore(onWidthChange, isWideScreen)
}
