import { Suspense } from 'react'
import { Route, Routes } from 'react-router'
import GuardedRouter from './components/GuardedRouter.tsx'
import SiteBanner from './components/SiteBanner.tsx'
import OfflineBanner from './components/OfflineBanner.tsx'
import ScrollToTop from './components/ScrollToTop.tsx'
import PageLoading from './components/PageLoading.tsx'
import NotFoundPage from './pages/NotFoundPage.tsx'
import { DesignerShell } from './homePages.ts'
import { AgreedDesignPage, ClosingPackPage, SharePage } from './sharePage.ts'

function App() {
  return (
    <GuardedRouter>
      <ScrollToTop />
      <div className="top-banners">
        <SiteBanner />
        <OfflineBanner />
      </div>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/s/:token" element={<SharePage />} />
          <Route path="/s/:token/closing" element={<ClosingPackPage />} />
          <Route path="/s/:token/final" element={<AgreedDesignPage />} />
          <Route path="/s/*" element={<NotFoundPage shared />} />
          <Route path="*" element={<DesignerShell />} />
        </Routes>
      </Suspense>
    </GuardedRouter>
  )
}

export default App
