import { useEffect } from 'react'
import { useLatestCallback } from './useLatestCallback.ts'

const listeners = new Set<(caseId: number) => void>()

export function announceRecorded(caseId: number): void {
  listeners.forEach((listener) => listener(caseId))
}

export function useWhenRecorded(caseId: number | null, reload: () => unknown): void {
  const heard = useLatestCallback((recordedIn: number) => {
    if (caseId === null || caseId === recordedIn) {
      void reload()
    }
  })
  useEffect(() => {
    listeners.add(heard)
    return () => {
      listeners.delete(heard)
    }
  }, [heard])
}
