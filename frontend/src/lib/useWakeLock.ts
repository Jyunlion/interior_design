import { useEffect } from 'react'

export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let left = false

    async function keepAwake() {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) {
        return
      }
      try {
        const held = await navigator.wakeLock.request('screen')
        if (left) {
          await held.release()
        } else {
          lock = held
        }
      } catch {
        lock = undefined
      }
    }

    void keepAwake()
    document.addEventListener('visibilitychange', keepAwake)
    return () => {
      left = true
      document.removeEventListener('visibilitychange', keepAwake)
      void lock?.release()
    }
  }, [])
}
