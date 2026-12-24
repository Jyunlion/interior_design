import { type Path, type To, parsePath } from 'react-router'

export type Place = Pick<Path, 'pathname' | 'search'>

type Guard = (sameScreen: boolean, leave: () => void) => boolean

let guard: Guard | null = null
let unsaved: () => boolean = () => false
let quiet = false

export function guardLeaving(next: Guard, anyUnsaved: () => boolean = () => false): () => void {
  guard = next
  unsaved = anyUnsaved
  return () => {
    if (guard === next) {
      guard = null
    }
  }
}

export function hasUnsaved(): boolean {
  return guard !== null && unsaved()
}

export function leaveQuietly(leave: () => unknown): void {
  quiet = true
  try {
    leave()
  } finally {
    quiet = false
  }
}

export function placeOf(to: To, shown: Place): Place {
  const { pathname, search = '' } = typeof to === 'string' ? parsePath(to) : to
  return { pathname: pathname ?? shown.pathname, search }
}

export function heldFromLeaving(shown: Place, next: Place, leave: () => void): boolean {
  const samePage = shown.pathname === next.pathname
  if (quiet || !guard || (samePage && shown.search === next.search)) {
    return false
  }
  return guard(samePage, leave)
}
