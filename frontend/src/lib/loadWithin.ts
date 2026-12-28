import { networkErrorMessage } from './network.ts'
import { ApiError, forgetSharedRequests } from '../api/request.ts'

export const loadLimitMs = 15_000

export function loadWithin<T>(load: () => Promise<T>, onLate?: (value: T) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let late = false
    const timer = setTimeout(() => {
      late = true
      forgetSharedRequests()
      reject(new ApiError(0, 'timeout', networkErrorMessage))
    }, loadLimitMs)
    load()
      .then((value) => (late ? onLate?.(value) : resolve(value)), reject)
      .finally(() => clearTimeout(timer))
  })
}
