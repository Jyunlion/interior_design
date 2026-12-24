import { useLayoutEffect, useRef } from 'react'

export function useListPlace(profileOnly: boolean) {
  const listTop = useRef(0)
  const wasOpen = useRef(profileOnly)
  useLayoutEffect(() => {
    if (profileOnly) {
      return undefined
    }
    const remember = () => {
      listTop.current = window.scrollY
    }
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [profileOnly])
  useLayoutEffect(() => {
    if (wasOpen.current !== profileOnly) {
      wasOpen.current = profileOnly
      window.scrollTo(0, profileOnly ? 0 : listTop.current)
    }
  }, [profileOnly])
}
