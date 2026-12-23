import { type ReactNode, startTransition, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type Navigator, Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router'
import { heldFromLeaving, placeOf } from '../lib/leaving.ts'

function GuardedRouter({ children }: { children: ReactNode }) {
  const [history] = useState(() => createBrowserHistory({ v5Compat: true }))
  const [shown, setShown] = useState({ action: history.action, location: history.location })
  const place = useRef(shown.location)
  const popping = useRef<'returning' | 'leaving' | null>(null)
  const leaveOnceBack = useRef<(() => void) | null>(null)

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
        place.current = location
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
    return {
      createHref: history.createHref,
      encodeLocation: history.encodeLocation,
      go: history.go,
      push: unlessHeld(history.push),
      replace: unlessHeld(history.replace),
    }
  }, [history])

  return (
    <Router location={shown.location} navigationType={shown.action} navigator={navigator}>
      {children}
    </Router>
  )
}

export default GuardedRouter
