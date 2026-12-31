import { useState } from 'react'

const keyOf = (name: string) => `opened:${name}`

function wasOpened(name: string): boolean {
  try {
    return sessionStorage.getItem(keyOf(name)) === 'yes'
  } catch {
    return false
  }
}

function remember(name: string, open: boolean): void {
  try {
    if (open) {
      sessionStorage.setItem(keyOf(name), 'yes')
    } else {
      sessionStorage.removeItem(keyOf(name))
    }
  } catch {
    return
  }
}

export function useKeptOpen(name: string): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => wasOpened(name))
  function change(next: boolean) {
    setOpen(next)
    remember(name, next)
  }
  return [open, change]
}
