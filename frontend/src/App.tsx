import { Suspense } from 'react'
import { Route, Routes } from 'react-router'
import GuardedRouter from './components/GuardedRouter.tsx'
import RequireLogin from './components/RequireLogin.tsx'
import SiteBanner from './components/SiteBanner.tsx'
import OfflineBanner from './components/OfflineBanner.tsx'
import ScrollToTop from './components/ScrollToTop.tsx'
import PageLoading from './components/PageLoading.tsx'
import NotFoundPage from './pages/NotFoundPage.tsx'
import { lazyCaseTabs } from './components/case/lazyTabs.ts'
import { QuickCaptureSheet } from './components/quick/lazySheet.ts'
import { lazyPage } from './lib/lazyPage.ts'
import { CaseDetailPage, CaseListPage, LoginPage } from './homePages.ts'
import { setUpOffline } from './offline/lazy.ts'
import { AgreedDesignPage, ClosingPackPage, SharePage } from './sharePage.ts'

const CaseFormPage = lazyPage(() => import('./pages/CaseFormPage.tsx'))
const CatalogPage = lazyPage(() => import('./pages/CatalogPage.tsx'))
const SchedulePage = lazyPage(() => import('./pages/SchedulePage.tsx'))
const CrewsPage = lazyPage(() => import('./pages/CrewsPage.tsx'))
const CrewContactPage = lazyPage(() => import('./pages/CrewContactPage.tsx'))
const ReceivablesPage = lazyPage(() => import('./pages/ReceivablesPage.tsx'))
const MonthlyReportPage = lazyPage(() => import('./pages/MonthlyReportPage.tsx'))
const TaxPeriodPage = lazyPage(() => import('./pages/TaxPeriodPage.tsx'))
const AnnualSummaryPage = lazyPage(() => import('./pages/AnnualSummaryPage.tsx'))
const PayeeAnnualPage = lazyPage(() => import('./pages/PayeeAnnualPage.tsx'))
const YearEndCheckPage = lazyPage(() => import('./pages/YearEndCheckPage.tsx'))
const CashFlowPage = lazyPage(() => import('./pages/CashFlowPage.tsx'))
const StudioPage = lazyPage(() => import('./pages/StudioPage.tsx'))
const CareGuidesPage = lazyPage(() => import('./pages/CareGuidesPage.tsx'))
const WorkStandardsPage = lazyPage(() => import('./pages/WorkStandardsPage.tsx'))
const PhotoListsPage = lazyPage(() => import('./pages/PhotoListsPage.tsx'))
const TodoTemplatesPage = lazyPage(() => import('./pages/TodoTemplatesPage.tsx'))
const ChangeOrderPage = lazyPage(() => import('./pages/ChangeOrderPage.tsx'))
const LineChatPage = lazyPage(() => import('./pages/LineChatPage.tsx'))
const SettlementPage = lazyPage(() => import('./pages/SettlementPage.tsx'))
const MeasurementsPage = lazyPage(() => import('./pages/MeasurementsPage.tsx'))
const QuotePage = lazyPage(() => import('./pages/QuotePage.tsx'))
const ProposalPage = lazyPage(() => import('./pages/ProposalPage.tsx'))
const ProposalPresentPage = lazyPage(() => import('./pages/ProposalPresentPage.tsx'))
const ConstructionContractPage = lazyPage(() => import('./pages/ConstructionContractPage.tsx'))
const DesignAgreementPage = lazyPage(() => import('./pages/DesignAgreementPage.tsx'))
const EstimatePage = lazyPage(() => import('./pages/EstimatePage.tsx'))
const NeedsPage = lazyPage(() => import('./pages/NeedsPage.tsx'))
const OutletsPage = lazyPage(() => import('./pages/OutletsPage.tsx'))
const CabinetsPage = lazyPage(() => import('./pages/CabinetsPage.tsx'))
const SurfacesPage = lazyPage(() => import('./pages/SurfacesPage.tsx'))
const FinalDesignPage = lazyPage(() => import('./pages/FinalDesignPage.tsx'))
const MeetingAgendaPage = lazyPage(() => import('./pages/MeetingAgendaPage.tsx'))
const FirstMeetingPage = lazyPage(() => import('./pages/FirstMeetingPage.tsx'))
const DrawingPinsPage = lazyPage(() => import('./pages/DrawingPinsPage.tsx'))
const DrawingSheetPage = lazyPage(() => import('./pages/DrawingSheetPage.tsx'))
const SiteLogFormPage = lazyPage(() => import('./pages/SiteLogFormPage.tsx'))
const SearchPage = lazyPage(() => import('./pages/SearchPage.tsx'))
const ClientIntakesPage = lazyPage(() => import('./pages/ClientIntakesPage.tsx'))
const FeedbackPage = lazyPage(() => import('./pages/FeedbackPage.tsx'))
const StopNoticesPage = lazyPage(() => import('./pages/StopNoticesPage.tsx'))
const BankReconcilePage = lazyPage(() => import('./pages/BankReconcilePage.tsx'))
const MaterialsPage = lazyPage(() => import('./pages/MaterialsPage.tsx'))
const MaterialBoardPage = lazyPage(() => import('./pages/MaterialBoardPage.tsx'))
const MaterialPage = lazyPage(() => import('./pages/MaterialPage.tsx'))
const InspirationsPage = lazyPage(() => import('./pages/InspirationsPage.tsx'))
const InspirationAddPage = lazyPage(() => import('./pages/InspirationAddPage.tsx'))
const PortfolioPages = lazyPage(() => import('./pages/PortfolioPages.tsx'))
const PhotoSpotPages = lazyPage(() => import('./pages/PhotoSpotPages.tsx'))
const PunchWalkPages = lazyPage(() => import('./pages/PunchWalkPages.tsx'))
const SpacesPage = lazyPage(() => import('./pages/SpacesPage.tsx'))
const WeeklyReportPage = lazyPage(() => import('./pages/WeeklyReportPage.tsx'))
const MaterialOrdersPage = lazyPage(() => import('./pages/MaterialOrdersPage.tsx'))

const designerPages = [CaseFormPage, CatalogPage, SchedulePage, CrewsPage, CrewContactPage, ReceivablesPage, MonthlyReportPage, TaxPeriodPage, AnnualSummaryPage, PayeeAnnualPage, YearEndCheckPage, CashFlowPage, StudioPage, CareGuidesPage, PhotoListsPage, WorkStandardsPage, TodoTemplatesPage, ChangeOrderPage, LineChatPage, SettlementPage, MeasurementsPage, QuotePage, ProposalPage, ProposalPresentPage, DesignAgreementPage, ConstructionContractPage, EstimatePage, NeedsPage, OutletsPage, CabinetsPage, SurfacesPage, SpacesPage, FinalDesignPage, MeetingAgendaPage, FirstMeetingPage, DrawingPinsPage, DrawingSheetPage, SiteLogFormPage, SearchPage, ClientIntakesPage, FeedbackPage, StopNoticesPage, BankReconcilePage, MaterialOrdersPage, MaterialsPage, MaterialPage, InspirationsPage, InspirationAddPage, PortfolioPages, PhotoSpotPages, WeeklyReportPage, PunchWalkPages]

function preloadDesignerPages() {
  for (const page of [CaseDetailPage, CaseListPage, QuickCaptureSheet, ...lazyCaseTabs, ...designerPages]) {
    page.preload()
  }
  void setUpOffline()
}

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
          <Route path="/login" element={<LoginPage />} />
          <Route path="/s/:token" element={<SharePage />} />
          <Route path="/s/:token/closing" element={<ClosingPackPage />} />
          <Route path="/s/:token/final" element={<AgreedDesignPage />} />
          <Route path="/s/*" element={<NotFoundPage shared />} />
          <Route element={<RequireLogin onSignedIn={preloadDesignerPages} />}>
            <Route path="/" element={<CaseListPage />} />
            <Route path="/cases/new" element={<CaseFormPage />} />
            <Route path="/cases/:caseId" element={<CaseDetailPage />} />
            <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
            <Route path="/cases/:caseId/change-orders/new" element={<ChangeOrderPage />} />
            <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
            <Route path="/cases/:caseId/site-logs/:logId/edit" element={<SiteLogFormPage />} />
            <Route path="/cases/:caseId/spots/*" element={<PhotoSpotPages />} />
            <Route path="/cases/:caseId/walk/*" element={<PunchWalkPages />} />
            <Route path="/cases/:caseId/weekly" element={<WeeklyReportPage />} />
            <Route path="/cases/:caseId/line" element={<LineChatPage />} />
            <Route path="/cases/:caseId/settlement" element={<SettlementPage />} />
            <Route path="/cases/:caseId/measurements" element={<MeasurementsPage />} />
            <Route path="/cases/:caseId/estimate" element={<EstimatePage />} />
            <Route path="/quotes/:quoteId" element={<QuotePage />} />
            <Route path="/proposals/:proposalId" element={<ProposalPage />} />
            <Route path="/proposals/:proposalId/present" element={<ProposalPresentPage />} />
            <Route path="/cases/:caseId/needs" element={<NeedsPage />} />
            <Route path="/cases/:caseId/outlets" element={<OutletsPage />} />
            <Route path="/cases/:caseId/cabinets" element={<CabinetsPage />} />
            <Route path="/cases/:caseId/surfaces" element={<SurfacesPage />} />
            <Route path="/cases/:caseId/spaces/:space?" element={<SpacesPage />} />
            <Route path="/cases/:caseId/final" element={<FinalDesignPage />} />
            <Route path="/cases/:caseId/agenda" element={<MeetingAgendaPage />} />
            <Route path="/cases/:caseId/first-meeting/:view?" element={<FirstMeetingPage />} />
            <Route path="/cases/:caseId/drawings/:groupId" element={<DrawingSheetPage />} />
            <Route path="/cases/:caseId/drawings/:groupId/pins" element={<DrawingPinsPage />} />
            <Route path="/construction-contracts/:contractId" element={<ConstructionContractPage />} />
            <Route path="/design-agreements/:agreementId" element={<DesignAgreementPage />} />
            <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/catalog/materials" element={<MaterialsPage />} />
            <Route path="/cases/:caseId/board" element={<MaterialBoardPage />} />
            <Route path="/catalog/materials/board" element={<MaterialBoardPage />} />
            <Route path="/catalog/materials/new" element={<MaterialPage key="new" />} />
            <Route path="/catalog/materials/:materialId" element={<MaterialPage />} />
            <Route path="/catalog/inspiration" element={<InspirationsPage />} />
            <Route path="/catalog/inspiration/new" element={<InspirationAddPage />} />
            <Route path="/catalog/portfolio/*" element={<PortfolioPages />} />
            <Route path="/money" element={<ReceivablesPage />} />
            <Route path="/money/report" element={<MonthlyReportPage />} />
            <Route path="/money/tax" element={<TaxPeriodPage />} />
            <Route path="/money/year" element={<AnnualSummaryPage />} />
            <Route path="/money/payees" element={<PayeeAnnualPage />} />
            <Route path="/money/year-end" element={<YearEndCheckPage />} />
            <Route path="/money/cash-flow" element={<CashFlowPage />} />
            <Route path="/money/reconcile" element={<BankReconcilePage />} />
            <Route path="/schedule" element={<SchedulePage />} />
            <Route path="/materials" element={<MaterialOrdersPage />} />
            <Route path="/crews" element={<CrewsPage />} />
            <Route path="/crews/:crewId" element={<CrewContactPage />} />
            <Route path="/studio" element={<StudioPage />} />
            <Route path="/studio/care-guides" element={<CareGuidesPage />} />
            <Route path="/studio/work-standards" element={<WorkStandardsPage />} />
            <Route path="/studio/photo-lists" element={<PhotoListsPage />} />
            <Route path="/studio/todo-templates" element={<TodoTemplatesPage />} />
            <Route path="/studio/stop-notices" element={<StopNoticesPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/intakes" element={<ClientIntakesPage />} />
            <Route path="/feedback" element={<FeedbackPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </GuardedRouter>
  )
}

export default App
