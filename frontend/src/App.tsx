import { BrowserRouter, Route, Routes } from 'react-router'
import RequireLogin from './components/RequireLogin.tsx'
import SiteBanner from './components/SiteBanner.tsx'
import OfflineBanner from './components/OfflineBanner.tsx'
import CaseDetailPage from './pages/CaseDetailPage.tsx'
import CaseFormPage from './pages/CaseFormPage.tsx'
import CaseListPage from './pages/CaseListPage.tsx'
import CatalogPage from './pages/CatalogPage.tsx'
import SchedulePage from './pages/SchedulePage.tsx'
import CrewsPage from './pages/CrewsPage.tsx'
import CrewContactPage from './pages/CrewContactPage.tsx'
import ReceivablesPage from './pages/ReceivablesPage.tsx'
import MonthlyReportPage from './pages/MonthlyReportPage.tsx'
import CashFlowPage from './pages/CashFlowPage.tsx'
import StudioPage from './pages/StudioPage.tsx'
import CareGuidesPage from './pages/CareGuidesPage.tsx'
import ChangeOrderPage from './pages/ChangeOrderPage.tsx'
import LineChatPage from './pages/LineChatPage.tsx'
import SettlementPage from './pages/SettlementPage.tsx'
import MeasurementsPage from './pages/MeasurementsPage.tsx'
import LoginPage from './pages/LoginPage.tsx'
import QuotePage from './pages/QuotePage.tsx'
import SharePage from './pages/SharePage.tsx'
import SiteLogFormPage from './pages/SiteLogFormPage.tsx'
import SearchPage from './pages/SearchPage.tsx'
import ClientIntakesPage from './pages/ClientIntakesPage.tsx'

function App() {
  return (
    <BrowserRouter>
      <div className="top-banners">
        <SiteBanner />
        <OfflineBanner />
      </div>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/s/:token" element={<SharePage />} />
        <Route element={<RequireLogin />}>
          <Route path="/" element={<CaseListPage />} />
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId/change-orders/new" element={<ChangeOrderPage />} />
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId/site-logs/:logId/edit" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId/line" element={<LineChatPage />} />
          <Route path="/cases/:caseId/settlement" element={<SettlementPage />} />
          <Route path="/cases/:caseId/measurements" element={<MeasurementsPage />} />
          <Route path="/quotes/:quoteId" element={<QuotePage />} />
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/money" element={<ReceivablesPage />} />
          <Route path="/money/report" element={<MonthlyReportPage />} />
          <Route path="/money/cash-flow" element={<CashFlowPage />} />
          <Route path="/schedule" element={<SchedulePage />} />
          <Route path="/crews" element={<CrewsPage />} />
          <Route path="/crews/:crewId" element={<CrewContactPage />} />
          <Route path="/studio" element={<StudioPage />} />
          <Route path="/studio/care-guides" element={<CareGuidesPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/intakes" element={<ClientIntakesPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
