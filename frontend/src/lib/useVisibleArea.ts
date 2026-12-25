import { type RefObject, useEffect } from 'react'

export function useVisibleArea(element: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const viewport = window.visualViewport
    const area = element.current
    if (!viewport || !area) {
      return
    }
    const fit = () => {
      area.style.setProperty('--visible-top', `${Math.round(viewport.offsetTop)}px`)
      area.style.setProperty('--visible-height', `${Math.round(viewport.height)}px`)
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
    }
  }, [element])
}
