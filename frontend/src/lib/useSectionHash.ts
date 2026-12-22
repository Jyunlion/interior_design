import { useEffect } from 'react'
import { openAllFolds, openFold } from './openFold.ts'

export function useSectionHash(ready: boolean) {
  useEffect(() => {
    if (!ready) {
      return undefined
    }
    const follow = () => openFold(window.location.hash.slice(1))
    follow()
    window.addEventListener('hashchange', follow)
    window.addEventListener('beforeprint', openAllFolds)
    return () => {
      window.removeEventListener('hashchange', follow)
      window.removeEventListener('beforeprint', openAllFolds)
    }
  }, [ready])
}
