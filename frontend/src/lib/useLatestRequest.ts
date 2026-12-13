import { useCallback, useRef } from 'react'

export function useLatestRequest() {
  const latest = useRef(0)
  return useCallback(() => {
    const ticket = ++latest.current
    return () => ticket === latest.current
  }, [])
}
