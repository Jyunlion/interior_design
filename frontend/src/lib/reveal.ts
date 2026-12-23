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

export function revealHeading(element: HTMLElement | null | undefined) {
  if (!element) {
    return
  }
  element.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
  element.focus({ preventScroll: true })
}

export function revealMessage(element: HTMLElement | null | undefined) {
  element?.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() })
}

export function revealPanel(element: HTMLElement | null | undefined) {
  element?.scrollIntoView?.({ block: 'nearest', behavior: scrollBehavior() })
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

const userScrollEvents = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const

let stopFollowing: () => void = () => undefined

export function revealWhenSettled(element: HTMLElement, settleMs = 3000): () => void {
  stopFollowing()
  element.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
  if (typeof ResizeObserver !== 'function') {
    return () => undefined
  }
  let height = document.body.scrollHeight
  const observer = new ResizeObserver(() => {
    if (document.body.scrollHeight !== height) {
      height = document.body.scrollHeight
      element.scrollIntoView?.({ block: 'start', behavior: 'auto' })
    }
  })
  observer.observe(document.body)
  const timer = window.setTimeout(stop, settleMs)
  userScrollEvents.forEach((name) => window.addEventListener(name, stop, { passive: true }))
  stopFollowing = stop
  function stop() {
    observer.disconnect()
    window.clearTimeout(timer)
    userScrollEvents.forEach((name) => window.removeEventListener(name, stop))
  }
  return stop
}
