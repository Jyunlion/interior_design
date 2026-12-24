import { isWideScreen } from './useWideScreen.ts'

const settleMs = 200
const lateLayoutMs = 400
const overlays = '[aria-modal], .sheet-backdrop, .action-bar, .page-header'

type Place = { element: Element; top: number }

function visibleTop(element: Element): number | null {
  if (!element.isConnected || element.getClientRects().length === 0) {
    return null
  }
  return element.getBoundingClientRect().top
}

function typingPlace(): Place | null {
  const field = document.activeElement
  if (!field?.matches('input, textarea, select') || field.closest(overlays)) {
    return null
  }
  const top = visibleTop(field)
  return top !== null && top >= 0 && top < window.innerHeight ? { element: field, top } : null
}

function readPlaces(): Place[] {
  const typing = typingPlace()
  if (typing) {
    return [typing]
  }
  if (window.scrollY < 8) {
    return []
  }
  const under = document.elementsFromPoint(window.innerWidth * 0.65, window.innerHeight * 0.3)
  return under.filter((element) => element.closest('.page') && !element.matches('.page') && !element.closest(overlays)).map((element) => ({ element, top: element.getBoundingClientRect().top }))
}

function returnTo(places: Place[]) {
  for (const { element, top } of places) {
    const now = visibleTop(element)
    if (now === null) {
      continue
    }
    if (isWideScreen() && element.closest('.desk__side')) {
      element.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    } else {
      window.scrollBy({ top: now - Math.min(top, window.innerHeight / 2), behavior: 'instant' })
    }
    return
  }
}

export function keepPlaceOnRotation(): () => void {
  let places: Place[] = []
  let width = window.innerWidth
  let reading = 0
  let returning = 0
  const later = () => {
    window.clearTimeout(reading)
    reading = window.setTimeout(() => {
      places = readPlaces()
    }, settleMs)
  }
  const stopReturning = () => window.clearTimeout(returning)
  const onResize = () => {
    if (window.innerWidth === width) {
      return
    }
    width = window.innerWidth
    window.clearTimeout(reading)
    stopReturning()
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => returnTo(places)))
    returning = window.setTimeout(() => {
      returnTo(places)
      later()
    }, lateLayoutMs)
  }
  const watched = ['scroll', 'click', 'focusin'] as const
  watched.forEach((name) => window.addEventListener(name, later, { passive: true }))
  window.addEventListener('pointerdown', stopReturning, { passive: true })
  window.addEventListener('resize', onResize)
  later()
  return () => {
    window.clearTimeout(reading)
    stopReturning()
    watched.forEach((name) => window.removeEventListener(name, later))
    window.removeEventListener('pointerdown', stopReturning)
    window.removeEventListener('resize', onResize)
  }
}
