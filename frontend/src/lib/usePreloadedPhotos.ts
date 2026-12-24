import { useEffect, useRef } from 'react'
import { useOnline } from './network.ts'

const atOnce = 2

export function usePreloadedPhotos(urls: string[]): void {
  const online = useOnline()
  const loaded = useRef(new Map<string, HTMLImageElement>())
  const wanted = urls.join('\n')

  useEffect(() => {
    let active = online
    const kept = loaded.current
    const waiting = wanted.split('\n').filter((url) => url && !kept.has(url))

    function next() {
      const url = active ? waiting.shift() : undefined
      if (!url) {
        return
      }
      const image = new Image()
      image.onload = () => {
        kept.set(url, image)
        next()
      }
      image.onerror = next
      image.src = url
    }

    Array.from({ length: atOnce }, next)
    return () => {
      active = false
    }
  }, [online, wanted])
}
