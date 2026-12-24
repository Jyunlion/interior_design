import { useSyncExternalStore } from 'react'

export const networkErrorMessage = '網路不穩，請稍後再試'
export const needsNetworkMessage = '這裡要連線才看得到'
export const uploadRetryDelays = [2000, 5000, 15000]

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline, () => true)
}

export function isRetryableStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500
}

export function waitForRetry(delay: number | null, signals: AbortSignal[]): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      window.removeEventListener('online', done)
      signals.forEach((signal) => signal.removeEventListener('abort', done))
      resolve()
    }
    if (signals.some((signal) => signal.aborted)) {
      resolve()
      return
    }
    const timer = delay !== null && isOnline() ? setTimeout(done, delay) : undefined
    window.addEventListener('online', done)
    signals.forEach((signal) => signal.addEventListener('abort', done))
  })
}
