import { isComposing } from './keyPress.ts'

const typingPlaces = 'input, textarea, select, [contenteditable]'

export function asksForSearch(event: KeyboardEvent): boolean {
  const target = event.target instanceof Element ? event.target : null
  if (event.defaultPrevented || event.repeat || event.altKey || isComposing(event) || target?.closest(typingPlaces) || document.querySelector('[aria-modal]')) {
    return false
  }
  const control = event.ctrlKey || event.metaKey
  return control ? !event.shiftKey && event.key.toLowerCase() === 'k' : event.key === '/'
}
