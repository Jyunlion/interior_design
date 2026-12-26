import { useState } from 'react'
import { useLocation } from 'react-router'

type PageState = { freshPage?: number } | null

export function useFreshPage(): number {
  const asked = (useLocation().state as PageState)?.freshPage ?? 0
  const [shown, setShown] = useState(asked)
  if (asked > 0 && asked !== shown) {
    setShown(asked)
    return asked
  }
  return shown
}
