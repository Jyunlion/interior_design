import { createContext, useCallback, useContext, useEffect, useRef, type RefObject, type SyntheticEvent } from 'react'
import { useLatestCallback } from './useLatestCallback.ts'

export type UnsavedEdit = {
  dirty: boolean
  what: string
  save: () => Promise<boolean>
  element: RefObject<HTMLElement | null>
}

export type UnsavedEditsRegistry = {
  add: (edit: RefObject<UnsavedEdit>) => () => void
  pending: () => UnsavedEdit[]
  ask: (send?: () => void) => void
}

export const UnsavedEditsContext = createContext<UnsavedEditsRegistry | null>(null)

export function differs(current: unknown, saved: unknown): boolean {
  return JSON.stringify(current) !== JSON.stringify(saved)
}

export function useUnsavedEdit(edit: UnsavedEdit) {
  const registry = useContext(UnsavedEditsContext)
  const latest = useRef(edit)
  useEffect(() => {
    latest.current = edit
  })
  useEffect(() => registry?.add(latest), [registry])
}

export function useGuardedSend<Args extends unknown[]>(send: (...args: Args) => unknown): (...args: Args) => void {
  const registry = useContext(UnsavedEditsContext)
  const latest = useLatestCallback(send)
  return useCallback(
    (...args: Args) => {
      if (registry && registry.pending().length > 0) {
        registry.ask(() => void latest(...args))
      } else {
        void latest(...args)
      }
    },
    [registry, latest],
  )
}

export function useNothingUnsaved(): (event?: SyntheticEvent) => boolean {
  const registry = useContext(UnsavedEditsContext)
  return useCallback(
    (event) => {
      if (!registry || registry.pending().length === 0) {
        return true
      }
      event?.preventDefault()
      registry.ask()
      return false
    },
    [registry],
  )
}
