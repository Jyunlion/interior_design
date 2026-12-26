import { useCallback, useRef, useState } from 'react'
import { vendorChecksApi } from '../api/vendorChecks.ts'
import type { VendorCheckInput } from '../api/types.ts'

export type KeptState = 'idle' | 'saving' | 'saved' | 'failed'

export function useKeptCheck() {
  const [state, setState] = useState<KeptState>('idle')
  const waiting = useRef<VendorCheckInput | null>(null)
  const running = useRef<Promise<boolean> | null>(null)

  const flush = useCallback((): Promise<boolean> => {
    async function send() {
      while (waiting.current) {
        const input = waiting.current
        waiting.current = null
        setState('saving')
        try {
          await vendorChecksApi.save(input)
        } catch {
          waiting.current ??= input
          setState('failed')
          return false
        }
        setState('saved')
      }
      return true
    }
    running.current ??= send().finally(() => {
      running.current = null
    })
    return running.current
  }, [])

  const keep = useCallback(
    (input: VendorCheckInput) => {
      waiting.current = input
      void flush()
    },
    [flush],
  )

  return { state, keep, flush }
}
