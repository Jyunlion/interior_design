import { useEffect, useState } from 'react'

export const largeTextKey = 'shareLargeText'
export const largeTextClass = 'share-large'

function readLargeText(): boolean {
  try {
    return localStorage.getItem(largeTextKey) === '1'
  } catch {
    return false
  }
}

function applyLargeText(on: boolean): void {
  try {
    if (on) {
      localStorage.setItem(largeTextKey, '1')
    } else {
      localStorage.removeItem(largeTextKey)
    }
  } catch {
    return
  }
}

export function useLargeText(): [boolean, (on: boolean) => void] {
  const [large, setLarge] = useState(readLargeText)

  useEffect(() => {
    document.documentElement.classList.toggle(largeTextClass, large)
    applyLargeText(large)
    return () => document.documentElement.classList.remove(largeTextClass)
  }, [large])

  return [large, setLarge]
}
