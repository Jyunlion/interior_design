import { useEffect } from 'react'
import { whenIdle } from './pageWork.ts'

export function useIdlePreload({ preload }: { preload: () => Promise<void> }) {
  useEffect(() => whenIdle(() => void preload()), [preload])
}
