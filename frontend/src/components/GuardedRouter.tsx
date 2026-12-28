import { type ReactNode, startTransition, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPath, type Navigator, Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router'
import { movesOnlyLayer } from '../lib/backLayer.ts'
import { heldFromLeaving, placeOf } from '../lib/leaving.ts'

function GuardedRouter({ children }: { children: ReactNode }) {
  const [history] = useState(() => createBrowserHistory({ v5Compat: true }))
  const [shown, setShown] = useState({ action: history.action, location: history.location, visit: 0 })
  const onScreen = useRef(shown)
  const place = useRef(shown.location)
  const popping = useRef<'returning' | 'leaving' | null>(null)
  const leaveOnceBack = useRef<(() => void) | null>(null)
  const opening = useRef<{ location: typeof shown.location; back: boolean } | null>(null)

  useInsertionEffect(() => {
    onScreen.current = shown
    if (opening.current?.location === shown.location) {
      opening.current = null
    }
  }, [shown])

  useLayoutEffect(
    () =>
      history.listen(({ action, location, delta }) => {
        const step = popping.current
        popping.current = null
        if (step === 'returning') {
          leaveOnceBack.current?.()
          leaveOnceBack.current = null
          return
        }
        const leave = () => {
          if (popping.current === 'returning') {
            leaveOnceBack.current = leave
            return
          }
          popping.current = 'leaving'
          history.go(delta ?? 0)
        }
        if (action === 'POP' && delta && step !== 'leaving' && heldFromLeaving(place.current, location, leave)) {
          popping.current = 'returning'
          history.go(-delta)
          return
        }
        const onlyLayer = movesOnlyLayer(place.current.state, location.state) && createPath(place.current) === createPath(location)
        place.current = location
        if (onlyLayer) {
          return
        }
        const otherPage = action !== 'REPLACE' && location.pathname !== onScreen.current.location.pathname
        opening.current = action === 'POP' || otherPage ? { location, back: action === 'POP' } : null
        startTransition(() => setShown(({ visit }) => ({ action, location, visit: otherPage ? visit + 1 : visit })))
      }),
    [history],
  )

  const navigator = useMemo<Navigator>(() => {
    const unlessHeld =
      (go: Navigator['push']): Navigator['push'] =>
      (to, state, options) => {
        const leave = () => go(to, state, options)
        const pageAlreadyLeft = onScreen.current.visit !== shown.visit
        if (!pageAlreadyLeft && !heldFromLeaving(place.current, placeOf(to, place.current), leave)) {
          leave()
        }
      }
    const replace = unlessHeld(history.replace)
    return {
      createHref: history.createHref,
      encodeLocation: history.encodeLocation,
      go: history.go,
      push: unlessHeld(history.push),
      replace: (to, state, options) => {
        const tidiesPageBeingLeft = opening.current !== null && (opening.current.back || placeOf(to, place.current).pathname === onScreen.current.location.pathname)
        if (!tidiesPageBeingLeft) {
          replace(to, state, options)
        }
      },
    }
  }, [history, shown.visit])

  return (
    <Router location={shown.location} navigationType={shown.action} navigator={navigator}>
      {children}
    </Router>
  )
}

export default GuardedRouter
