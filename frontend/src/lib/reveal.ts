export function scrollBehavior(): ScrollBehavior {
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return reduced ? 'auto' : 'smooth'
}

export function revealField(element: HTMLElement | null | undefined) {
  if (!element) {
    return
  }
  element.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() })
  element.focus({ preventScroll: true })
}

export function revealMessage(element: HTMLElement | null | undefined) {
  element?.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() })
}

export function tabsOutOfView(anchorTop: number, viewportHeight: number, headerHeight: number): boolean {
  return anchorTop < headerHeight || anchorTop > viewportHeight / 2
}

export function revealTabs(anchor: HTMLElement | null | undefined, headerHeight = 56) {
  if (!anchor || !tabsOutOfView(anchor.getBoundingClientRect().top, window.innerHeight, headerHeight)) {
    return
  }
  anchor.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
}
