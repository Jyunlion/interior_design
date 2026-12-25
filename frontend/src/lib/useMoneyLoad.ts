import { useWhenRecorded } from './recorded.ts'
import { useFreshLoad, type FreshLoad } from './useFreshLoad.ts'

export function useMoneyLoad<T>(key: string, request: () => Promise<T>, show: (value: T) => void, fail: (failure: unknown) => void): FreshLoad {
  const fresh = useFreshLoad(key, request, show, fail)
  useWhenRecorded(null, fresh.load)
  return fresh
}
