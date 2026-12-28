import { type RefObject, useEffect } from 'react'
import { focusIsLost, focusRegion } from './focus.ts'

export function useModalFocus(sheet: RefObject<HTMLElement | null>, opener: RefObject<HTMLElement | null>, content: unknown, modal = true) {
  useEffect(() => {
    const page = document.getElementById('root')
    const button = opener.current
    if (modal) {
      page?.setAttribute('inert', '')
      document.body.style.overflow = 'hidden'
    }
    return () => {
      if (!document.querySelector('[aria-modal="true"]')) {
        page?.removeAttribute('inert')
        document.body.style.overflow = ''
      }
      button?.focus({ preventScroll: true })
    }
  }, [opener, modal])

  useEffect(() => {
    if (focusIsLost() || !sheet.current?.contains(document.activeElement)) {
      focusRegion(sheet.current)
    }
  }, [sheet, content])
}
