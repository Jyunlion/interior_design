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

const glideMs = 400

const handBackEvents = ['popstate', 'wheel', 'touchstart'] as const

const placeSlack = 2

function pageHeight(): number {
  return document.documentElement.scrollHeight
}

let stopGliding: () => void = () => undefined

function glideAlong(screen: Element, jump: () => void) {
  stopGliding()
  const from = window.scrollY
  jump()
  const distance = window.scrollY - from
  if (Math.abs(distance) < 1) {
    return
  }
  const page = window.location.pathname
  const height = pageHeight()
  const placeAt = (top: number) => {
    window.scrollTo({ top, behavior: 'instant' })
    return window.scrollY
  }
  let placed = placeAt(from)
  const startedAt = performance.now()
  let frame = requestAnimationFrame(move)
  handBackEvents.forEach((name) => window.addEventListener(name, stop, { capture: true, passive: true }))
  stopGliding = stop
  function move(now: number) {
    const shift = Math.abs(window.scrollY - placed)
    const samePage = window.location.pathname === page && screen.isConnected
    if (shift > placeSlack || !samePage) {
      stop()
      const contentShifted = samePage && shift <= Math.abs(pageHeight() - height) + placeSlack
      if (contentShifted) {
        glideAlong(screen, jump)
      }
      return
    }
    const left = 1 - Math.min(1, Math.max(0, (now - startedAt) / glideMs))
    placed = placeAt(from + distance * (1 - left ** 3))
    if (left > 0) {
      frame = requestAnimationFrame(move)
    } else {
      stop()
    }
  }
  function stop() {
    cancelAnimationFrame(frame)
    handBackEvents.forEach((name) => window.removeEventListener(name, stop, { capture: true }))
  }
}

export function glideTo(element: Element | null | undefined, options: Pick<ScrollIntoViewOptions, 'block' | 'inline'>) {
  if (!element) {
    return
  }
  const jump = () => element.scrollIntoView?.({ ...options, behavior: 'auto' })
  if (scrollBehavior() === 'smooth') {
    glideAlong(element.closest('main') ?? element, jump)
  } else {
    jump()
  }
}

const sideColumnGap = 12

export function bringIntoView(element: HTMLElement, block: ScrollLogicalPosition, behavior: ScrollBehavior) {
  const side = isWideScreen() ? element.closest('.desk__side') : null
  if (side) {
    side.scrollTo({ top: side.scrollTop + element.getBoundingClientRect().top - side.getBoundingClientRect().top - sideColumnGap, behavior })
    return
  }
  if (behavior === 'smooth') {
    glideTo(element, { block })
    return
  }
  stopGliding()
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
  glideTo(element, { block: 'nearest' })
}

export function tabsOutOfView(anchorTop: number, viewportHeight: number, headerHeight: number): boolean {
  return anchorTop < headerHeight || anchorTop > viewportHeight / 2
}

export function revealTabs(anchor: HTMLElement | null | undefined, headerHeight = 56) {
  if (!anchor || !tabsOutOfView(anchor.getBoundingClientRect().top, window.innerHeight, headerHeight)) {
    return
  }
  glideTo(anchor, { block: 'start' })
}

function stayPutUntilTouched() {
  const { style } = document.documentElement
  style.setProperty('overflow-anchor', 'none')
  userScrollEvents.forEach((name) => window.addEventListener(name, release, { passive: true }))
  function release() {
    style.removeProperty('overflow-anchor')
    userScrollEvents.forEach((name) => window.removeEventListener(name, release))
  }
}

export function startAtTabs(anchor: HTMLElement | null, headerHeight = 56) {
  stayPutUntilTouched()
  if (anchor && tabsOutOfView(anchor.getBoundingClientRect().top, window.innerHeight, headerHeight)) {
    bringIntoView(anchor, 'start', 'auto')
  }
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
