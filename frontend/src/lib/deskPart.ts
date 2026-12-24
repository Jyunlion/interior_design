import { useEffect, useState, type ComponentType } from 'react'
import { useWideScreen } from './useWideScreen.ts'

export type DeskPart<P> = ComponentType<P> | 'loading' | null

export function deskPart<P>(load: () => Promise<{ default: ComponentType<P> }>): () => DeskPart<P> {
  let loaded: ComponentType<P> | null = null

  return function useDeskPart() {
    const wide = useWideScreen()
    const [found, setFound] = useState<{ part: ComponentType<P> | null } | null>(() => loaded && { part: loaded })

    useEffect(() => {
      if (!wide || found) {
        return
      }
      let current = true
      load()
        .then((module) => {
          loaded = module.default
          return module.default
        })
        .catch(() => null)
        .then((part) => {
          if (current) {
            setFound({ part })
          }
        })
      return () => {
        current = false
      }
    }, [wide, found])

    if (!wide) {
      return null
    }
    return found ? found.part : 'loading'
  }
}
