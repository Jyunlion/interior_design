import { useCallback, useRef, useState } from 'react'

export function useSingleRun() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)

  const run = useCallback(async (work: () => Promise<unknown>) => {
    if (running.current) {
      return
    }
    running.current = true
    setBusy(true)
    try {
      await work()
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])

  return { busy, run }
}
