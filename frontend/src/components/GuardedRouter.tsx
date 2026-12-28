import { type ReactNode, startTransition, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPath, type Navigator, Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router'
import { movesOnlyLayer } from '../lib/backLayer.ts'
import { heldFromLeaving, placeOf } from '../lib/leaving.ts'

function GuardedRouter({ children }: { children: ReactNode }) {
  const [history] = useState(() => createBrowserHistory({ v5Compat: true }))
  const [shown, setShown] = useState({ action: history.action, location: history.location })
  const place = useRef(shown.location)
  const popping = useRef<'returning' | 'leaving' | null>(null)
  const leaveOnceBack = useRef<(() => void) | null>(null)
  const goneBackTo = useRef<typeof shown.location | null>(null)

  useInsertionEffect(() => {
    if (goneBackTo.current === shown.location) {
      goneBackTo.current = null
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
        goneBackTo.current = action === 'POP' ? location : null
        startTransition(() => setShown({ action, location }))
      }),
    [history],
  )

  const navigator = useMemo<Navigator>(() => {
    const unlessHeld =
      (go: Navigator['push']): Navigator['push'] =>
      (to, state, options) => {
        const leave = () => go(to, state, options)
        if (!heldFromLeaving(place.current, placeOf(to, place.current), leave)) {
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
        const fromPageAlreadyLeft = goneBackTo.current !== null
        if (!fromPageAlreadyLeft) {
          replace(to, state, options)
        }
      },
    }
  }, [history])

  return (
    <Router location={shown.location} navigationType={shown.action} navigator={navigator}>
      {children}
    </Router>
  )
}

export default GuardedRouter
