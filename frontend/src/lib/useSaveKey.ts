import { useEffect } from 'react'
import { isSaveKey } from './gridKeys.ts'
import { useLatestCallback } from './useLatestCallback.ts'

export function useSaveKey(active: boolean, save: () => void) {
  const saveNow = useLatestCallback(save)

  useEffect(() => {
    if (!active) {
      return
    }
    function press(event: KeyboardEvent) {
      if (isSaveKey(event)) {
        event.preventDefault()
        if (!event.repeat) {
          saveNow()
        }
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [active, saveNow])
}
