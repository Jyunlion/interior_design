import type { MessageStyle } from '../api/types.ts'

const styleKey = 'message-style'

let current: MessageStyle | null | undefined

function keptStyle(): MessageStyle | null {
  try {
    return JSON.parse(localStorage.getItem(styleKey) ?? 'null') as MessageStyle | null
  } catch {
    return null
  }
}

export function styleNow(): MessageStyle | null {
  if (current === undefined) {
    current = keptStyle()
  }
  return current
}

export function rememberMessageStyle(style: MessageStyle | null | undefined): void {
  current = style ?? null
  try {
    if (style) {
      localStorage.setItem(styleKey, JSON.stringify(style))
    } else {
      localStorage.removeItem(styleKey)
    }
  } catch {
    return
  }
}

export function inStyle<T>(style: MessageStyle | null, build: () => T): T {
  const before = styleNow()
  current = style
  try {
    return build()
  } finally {
    current = before
  }
}
