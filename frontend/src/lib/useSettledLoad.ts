import { useEffect, useState } from 'react'
import { type Loaded, useLoaded } from './useLoaded.ts'

const settleMs = 300

export function useSettled<T>(value: T, ms = settleMs, first: T = value): T {
  const [settled, setSettled] = useState(first)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms)
    return () => window.clearTimeout(timer)
  }, [value, ms])
  return settled
}

export function useSettledLoad<T>(key: string | null, load: () => Promise<T>): Loaded<T> {
  const settled = useSettled(key)
  const loaded = useLoaded(settled, load)
  if (key === null) {
    return { ...loaded, phase: 'ready', value: null }
  }
  return key === settled ? loaded : { ...loaded, phase: 'loading', value: null }
}
