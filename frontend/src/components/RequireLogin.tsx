import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { api } from '../api/client.ts'
import { probablySignedIn } from '../lib/sessionHint.ts'

type AuthState = 'checking' | 'in' | 'out'

function RequireLogin() {
  const [state, setState] = useState<AuthState>('checking')
  const [optimistic] = useState(probablySignedIn)
  const location = useLocation()

  useEffect(() => {
    let active = true
    api
      .me()
      .then((me) => active && setState(me.authenticated ? 'in' : 'out'))
      .catch(() => active && setState('out'))
    return () => {
      active = false
    }
  }, [])

  if (state === 'checking' && !optimistic) {
    return <p className="page muted">載入中…</p>
  }
  if (state === 'out') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}

export default RequireLogin
