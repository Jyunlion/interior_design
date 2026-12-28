import { useRef, useState } from 'react'

export function useListDraft<T>(first: T | (() => T)) {
  const [draft, setDraft] = useState(first)
  const latest = useRef(draft)

  function change(next: T) {
    latest.current = next
    setDraft(next)
  }

  function isLatest(saved: T): boolean {
    return latest.current === saved
  }

  function startNext(saved: T, next: T): boolean {
    const untouched = isLatest(saved)
    if (untouched) {
      change(next)
    }
    return untouched
  }

  return { draft, change, isLatest, startNext }
}
