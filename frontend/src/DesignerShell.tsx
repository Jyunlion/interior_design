import { useEffect, useReducer } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import CaseDimensions from './components/dimensions/CaseDimensions.tsx'
import PagesArriving from './components/PagesArriving.tsx'
import RequireLogin from './components/RequireLogin.tsx'
import { CaseDetailPage, CaseListPage, LoginPage } from './homePages.ts'
import { arrivedPages, loadLaterPages, preloadLaterPages } from './laterPages.ts'
import { loadCaseTabList, readAhead } from './lib/readAhead.ts'
import NotFoundPage from './pages/NotFoundPage.tsx'

function preloadDesignerPages() {
  loadLaterPages()
    .then((pages) => pages.preloadDesignerPages())
    .catch(() => undefined)
}

function DesignerShell() {
  const { pathname, search } = useLocation()
  const [, showArrivedPages] = useReducer((times: number) => times + 1, 0)
  readAhead(pathname, search)
  useEffect(() => {
    void preloadLaterPages()
    loadCaseTabList().catch(() => undefined)
  }, [])
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireLogin onSignedIn={preloadDesignerPages} />}>
        <Route element={<CaseDimensions />}>
          <Route path="/" element={<CaseListPage />} />
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
          {arrivedPages()?.designerRoutes ?? <Route path="/*" element={<PagesArriving onArrived={showArrivedPages} />} />}
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default DesignerShell
