import { useEffect, useState, type ComponentType } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { sessionApi } from '../api/request.ts'
import { whenIdle } from '../lib/lazyPage.ts'
import { probablySignedIn } from '../lib/sessionHint.ts'
import UnsavedEdits from './UnsavedEdits.tsx'

type AuthState = 'checking' | 'in' | 'out'

type Props = { onSignedIn?: () => void }

function RequireLogin({ onSignedIn }: Props) {
  const [state, setState] = useState<AuthState>('checking')
  const [optimistic] = useState(probablySignedIn)
  const [Sender, setSender] = useState<ComponentType | null>(null)
  const location = useLocation()

  useEffect(() => {
    let active = true
    sessionApi
      .me()
      .then((me) => active && setState(me.authenticated ? 'in' : 'out'))
      .catch(() => active && setState('out'))
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (state !== 'in') {
      return
    }
    return whenIdle(() => {
      onSignedIn?.()
      import('./quick/QuickSender.tsx').then(
        (loaded) => setSender(() => loaded.default),
        () => undefined,
      )
    })
  }, [state, onSignedIn])

  if (state === 'checking' && !optimistic) {
    return <p className="page muted">載入中…</p>
  }
  if (state === 'out') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return (
    <UnsavedEdits page>
      <Outlet />
      {Sender && <Sender />}
    </UnsavedEdits>
  )
}

export default RequireLogin
