import { useEffect, useState } from 'react'
import { useLatestCallback } from './useLatestCallback.ts'
import type { Needed } from './useLoaded.ts'

export type WhenLoaded = { start: () => void; skip: () => void; cancel: () => void; waiting: boolean; failed: boolean }

export function allLoaded(needs: Needed[]): boolean {
  return needs.every(({ phase }) => phase === 'ready')
}

export function useWhenLoaded(needs: Needed[], act: () => void): WhenLoaded {
  const [phase, setPhase] = useState<'idle' | 'waiting' | 'failed'>('idle')
  const [released, setReleased] = useState(0)
  const actLatest = useLatestCallback(act)
  const ready = allLoaded(needs)

  if (phase === 'waiting' && ready) {
    setPhase('idle')
    setReleased(released + 1)
  } else if (phase === 'waiting' && needs.some((need) => need.phase === 'failed')) {
    setPhase('failed')
  }

  useEffect(() => {
    if (released > 0) {
      actLatest()
    }
  }, [released, actLatest])

  function start() {
    if (phase === 'waiting') {
      return
    }
    if (ready) {
      setPhase('idle')
      act()
      return
    }
    setPhase('waiting')
    needs.filter((need) => need.phase === 'failed').forEach((need) => need.reload())
  }

  function cancel() {
    setPhase('idle')
  }

  function skip() {
    cancel()
    act()
  }

  return { start, skip, cancel, waiting: phase === 'waiting', failed: phase === 'failed' && !ready }
}
