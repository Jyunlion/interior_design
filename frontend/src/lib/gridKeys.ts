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

function commandKey(press: KeyPress): string {
  return !isComposing(press) && (press.ctrlKey || press.metaKey) && !press.altKey ? press.key.toLowerCase() : ''
}

export function isSaveKey(press: KeyPress): boolean {
  return commandKey(press) === 's' && !press.shiftKey
}

export function historyAction(press: KeyPress): 'undo' | 'redo' | null {
  const key = commandKey(press)
  if (key === 'z') {
    return press.shiftKey ? 'redo' : 'undo'
  }
  return key === 'y' && !press.shiftKey ? 'redo' : null
}

export function tabStep(press: KeyPress): 1 | -1 | null {
  if (press.key !== 'Tab' || isComposing(press) || press.ctrlKey || press.metaKey || press.altKey) {
    return null
  }
  return press.shiftKey ? -1 : 1
}
