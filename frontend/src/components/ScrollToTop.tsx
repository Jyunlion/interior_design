import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

function ScrollToTop() {
  const { pathname } = useLocation()
  const goingBack = useNavigationType() === 'POP'
  const shown = useRef(pathname)

  useLayoutEffect(() => {
    if (shown.current === pathname) {
      return
    }
    shown.current = pathname
    if (!goingBack) {
      window.scrollTo(0, 0)
    }
  }, [pathname, goingBack])

  return null
}

export default ScrollToTop
