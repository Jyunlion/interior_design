import { isSharePath } from '../sharePage.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'

function PageLoading() {
  const besideNav = useWideScreen() && !isSharePath(window.location.pathname)
  return (
    <>
      {besideNav && <div className="side-nav" />}
      <p className="page muted">載入中…</p>
    </>
  )
}

export default PageLoading
