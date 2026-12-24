import { isComposing, type KeyPress } from './keyPress.ts'

export type GridAction = 'next' | 'up' | 'down' | 'moveUp' | 'moveDown' | 'restore' | 'menu'

export function gridAction(press: KeyPress): GridAction | null {
  if (isComposing(press) || press.ctrlKey || press.metaKey) {
    return null
  }
  if (press.key === 'ArrowUp' || press.key === 'ArrowDown') {
    const up = press.key === 'ArrowUp'
    if (press.shiftKey) {
      return null
    }
    return press.altKey ? (up ? 'moveUp' : 'moveDown') : up ? 'up' : 'down'
  }
  if (press.key === 'ContextMenu' || (press.key === 'F10' && press.shiftKey)) {
    return 'menu'
  }
  if (press.altKey) {
    return null
  }
  if (press.key === 'Enter') {
    return press.shiftKey ? 'up' : 'next'
  }
  return press.key === 'Escape' ? 'restore' : null
}
