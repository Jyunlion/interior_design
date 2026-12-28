import { isWideScreen } from './useWideScreen.ts'

const touches = ['pointerdown', 'touchstart', 'wheel', 'keydown', 'click'] as const

let touchedPage = ''

function rememberTouch() {
  touchedPage = window.location.href
}

touches.forEach((name) => window.addEventListener(name, rememberTouch, { capture: true, passive: true }))

function pageJustOpened(): boolean {
  return touchedPage !== window.location.href
}

export function scrollBehavior(): ScrollBehavior {
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return reduced || pageJustOpened() ? 'auto' : 'smooth'
}

const sideColumnGap = 12

export function bringIntoView(element: HTMLElement, block: ScrollLogicalPosition, behavior: ScrollBehavior) {
  const side = isWideScreen() ? element.closest('.desk__side') : null
  if (side) {
    side.scrollTo({ top: side.scrollTop + element.getBoundingClientRect().top - side.getBoundingClientRect().top - sideColumnGap, behavior })
    return
  }
  element.scrollIntoView?.({ block, behavior })
}

const userScrollEvents = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const

const smoothScrollMs = 800

function isOffScreen(element: HTMLElement): boolean {
  const { top, bottom } = element.getBoundingClientRect()
  return bottom <= 0 || top >= window.innerHeight
}

let stopLanding: () => void = () => undefined

function landOn(element: HTMLElement) {
  stopLanding()
  bringIntoView(element, 'center', scrollBehavior())
  const timer = window.setTimeout(() => {
    stop()
    if (element.isConnected && isOffScreen(element)) {
      bringIntoView(element, 'center', 'auto')
    }
  }, smoothScrollMs)
  userScrollEvents.forEach((name) => window.addEventListener(name, stop, { passive: true }))
  stopLanding = stop
  function stop() {
    window.clearTimeout(timer)
    userScrollEvents.forEach((name) => window.removeEventListener(name, stop))
  }
}

export function revealField(element: HTMLElement | null | undefined) {
  if (!element) {
    return
  }
  landOn(element)
  element.focus({ preventScroll: true })
}

export function revealHeading(element: HTMLElement | null | undefined) {
  if (!element) {
    return
  }
  bringIntoView(element, 'start', scrollBehavior())
  element.focus({ preventScroll: true })
}

export function revealMessage(element: HTMLElement | null | undefined) {
  if (element) {
    landOn(element)
  }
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

let stopFollowing: () => void = () => undefined

export function revealWhenSettled(element: HTMLElement, settleMs = 3000): () => void {
  stopFollowing()
  bringIntoView(element, 'start', scrollBehavior())
  if (typeof ResizeObserver !== 'function') {
    return () => undefined
  }
  let height = document.body.scrollHeight
  const observer = new ResizeObserver(() => {
    if (document.body.scrollHeight !== height) {
      height = document.body.scrollHeight
      bringIntoView(element, 'start', 'auto')
    }
  })
  observer.observe(document.body)
  const landed = window.setTimeout(() => {
    if (element.isConnected && isOffScreen(element)) {
      bringIntoView(element, 'start', 'auto')
    }
  }, smoothScrollMs)
  const timer = window.setTimeout(stop, settleMs)
  userScrollEvents.forEach((name) => window.addEventListener(name, stop, { passive: true }))
  stopFollowing = stop
  function stop() {
    observer.disconnect()
    window.clearTimeout(landed)
    window.clearTimeout(timer)
    userScrollEvents.forEach((name) => window.removeEventListener(name, stop))
  }
  return stop
}
