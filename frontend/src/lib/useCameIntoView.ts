import { type RefObject, useEffect, useRef, useState } from 'react'

export function useCameIntoView<T extends Element>(alreadyInView: boolean): [RefObject<T | null>, boolean] {
  const place = useRef<T>(null)
  const [came, setCame] = useState(() => typeof IntersectionObserver !== 'function')
  const waiting = !alreadyInView && !came

  useEffect(() => {
    if (!waiting || !place.current) {
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) {
        setCame(true)
      }
    })
    observer.observe(place.current)
    return () => observer.disconnect()
  }, [waiting])

  return [place, !waiting]
}
