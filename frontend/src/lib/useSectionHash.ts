import { useEffect } from 'react'
import { revealWhenSettled } from './reveal.ts'
import { openAllFolds, openFold } from './openFold.ts'

export function useSectionHash(ready: boolean) {
  useEffect(() => {
    if (!ready) {
      return undefined
    }
    const follow = () => openFold(window.location.hash.slice(1))
    follow()
    const arrivedAt = document.getElementById(window.location.hash.slice(1))
    const stopFollowing = arrivedAt ? revealWhenSettled(arrivedAt) : undefined
    window.addEventListener('hashchange', follow)
    window.addEventListener('beforeprint', openAllFolds)
    return () => {
      stopFollowing?.()
      window.removeEventListener('hashchange', follow)
      window.removeEventListener('beforeprint', openAllFolds)
    }
  }, [ready])
}
