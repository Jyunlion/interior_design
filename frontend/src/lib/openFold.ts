export const crewPhotoListId = 'crew-photo-list'

function foldOf(target: HTMLElement): HTMLDetailsElement | null {
  return target.closest('details') ?? target.querySelector('details')
}

export function openFold(id: string) {
  const target = document.getElementById(id)
  if (!target) {
    return
  }
  const fold = foldOf(target)
  if (fold) {
    fold.open = true
  }
  target.scrollIntoView?.({ block: 'start' })
}

export function openFoldAndFocus(id: string) {
  openFold(id)
  const target = document.getElementById(id)
  const landing = target && (target.closest('summary') ?? target.querySelector<HTMLElement>('button, a, input'))
  landing?.focus({ preventScroll: true })
}

export function openAllFolds() {
  document.querySelectorAll('details').forEach((details) => {
    details.open = true
  })
}
