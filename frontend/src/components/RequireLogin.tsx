import { Fragment, Suspense, useEffect, useState, type ComponentType } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { sessionApi } from '../api/request.ts'
import { lazyPage } from '../lib/lazyPage.ts'
import { whenPageReady } from '../lib/pageWork.ts'
import { probablySignedIn } from '../lib/sessionHint.ts'
import { useOnline } from '../lib/network.ts'
import { useTaskRound } from '../lib/taskRound.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import { leaveKept, useKept } from '../offline/keptData.ts'
import { NeedsNetworkPage } from '../offline/lazy.ts'
import { useNeedsNetwork } from '../offline/pages.ts'
import { RoundBar } from './round/lazyBar.ts'
import UnsavedEdits from './UnsavedEdits.tsx'

const SideNav = lazyPage(() => import('./SideNav.tsx'))

type AuthState = 'checking' | 'in' | 'out'

type Props = { onSignedIn?: () => void }

function RequireLogin({ onSignedIn }: Props) {
  const [state, setState] = useState<AuthState>('checking')
  const [optimistic] = useState(probablySignedIn)
  const [Sender, setSender] = useState<ComponentType | null>(null)
  const wide = useWideScreen()
  const location = useLocation()
  const online = useOnline()
  const visit = useKept('visit')
  const round = useTaskRound()
  const needsNetwork = useNeedsNetwork(location.pathname, online)

  useEffect(() => {
    let active = true
    sessionApi
      .me()
      .then((me) => active && setState(me.authenticated ? 'in' : 'out'))
      .catch(() => active && setState((current) => (current === 'in' || probablySignedIn() ? 'in' : 'out')))
    return () => {
      active = false
    }
  }, [online, visit])

  useEffect(() => leaveKept, [location.pathname])

  useEffect(() => {
    if (state !== 'in') {
      return
    }
    return whenPageReady(() => {
      onSignedIn?.()
      import('./AfterSignIn.tsx').then(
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
      {round && location.pathname !== '/' && (
        <Suspense fallback={null}>
          <RoundBar round={round} />
        </Suspense>
      )}
      <Fragment key={visit}>
        {wide && (
          <Suspense fallback={<div className="side-nav" />}>
            <SideNav />
          </Suspense>
        )}
        {needsNetwork ? <NeedsNetworkPage /> : <Outlet />}
      </Fragment>
      {Sender && <Sender />}
    </UnsavedEdits>
  )
}

export default RequireLogin
