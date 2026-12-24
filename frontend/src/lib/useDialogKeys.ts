import { type RefObject, useEffect, useEffectEvent, useRef } from 'react'

export function useDialogKeys<E extends HTMLElement>(keys: Record<string, () => void>, modal = true): RefObject<E | null> {
  const first = useRef<E>(null)
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) {
      return
    }
    if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) || event.key === 'Escape') {
      keys[event.key]?.()
    }
  })

  useEffect(() => {
    if (!modal) {
      return
    }
    const opener = document.activeElement
    const listener = (event: KeyboardEvent) => press(event)
    first.current?.focus({ preventScroll: true })
    document.addEventListener('keydown', listener)
    return () => {
      document.removeEventListener('keydown', listener)
      if (opener instanceof HTMLElement) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [modal])

  return first
}
