export function focusIsLost(): boolean {
  return !document.activeElement || document.activeElement === document.body
}

export function focusRegion(region: HTMLElement | null | undefined) {
  if (!region) {
    return
  }
  if (!region.hasAttribute('tabindex')) {
    region.tabIndex = -1
  }
  region.focus({ preventScroll: true })
}

export function keepKeyboard(event: { preventDefault: () => void }): void {
  event.preventDefault()
}
