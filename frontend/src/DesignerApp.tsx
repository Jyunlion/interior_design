import { Route } from 'react-router'
import { QuickCaptureSheet } from './components/quick/lazySheet.ts'
import { RoundBar } from './components/round/lazyBar.ts'
import { lazyPage } from './lib/lazyPage.ts'
import { CaseDetailPage, CaseListPage } from './homePages.ts'
import { oneAtATime } from './lib/pageWork.ts'
import { loadCaseTabList } from './lib/readAhead.ts'
import { setUpOffline } from './offline/lazy.ts'

const CaseFormPage = lazyPage(() => import('./pages/CaseFormPage.tsx'))
const CatalogPage = lazyPage(() => import('./pages/CatalogPage.tsx'))
const PriceCheckPage = lazyPage(() => import('./pages/PriceCheckPage.tsx'))
const SchedulePage = lazyPage(() => import('./pages/SchedulePage.tsx'))
const YearGoalPage = lazyPage(() => import('./pages/YearGoalPage.tsx'))
const StudioCostsPage = lazyPage(() => import('./pages/StudioCostsPage.tsx'))
const CrewWeekPage = lazyPage(() => import('./pages/CrewWeekPage.tsx'))
const HalfYearPage = lazyPage(() => import('./pages/HalfYearPage.tsx'))
const DesignBoardPage = lazyPage(() => import('./pages/DesignBoardPage.tsx'))
const StandInPage = lazyPage(() => import('./pages/StandInPage.tsx'))
const CrewsPage = lazyPage(() => import('./pages/CrewsPage.tsx'))
const ReceivablesPage = lazyPage(() => import('./pages/ReceivablesPage.tsx'))
const MonthlyReportPage = lazyPage(() => import('./pages/MonthlyReportPage.tsx'))
const TaxPeriodPage = lazyPage(() => import('./pages/TaxPeriodPage.tsx'))
const AnnualSummaryPage = lazyPage(() => import('./pages/AnnualSummaryPage.tsx'))
const PayeeAnnualPage = lazyPage(() => import('./pages/PayeeAnnualPage.tsx'))
const YearEndCheckPage = lazyPage(() => import('./pages/YearEndCheckPage.tsx'))
const CashFlowPage = lazyPage(() => import('./pages/CashFlowPage.tsx'))
const PayCrewsPage = lazyPage(() => import('./pages/PayCrewsPage.tsx'))
const LaborReceiptPage = lazyPage(() => import('./pages/LaborReceiptPage.tsx'))
const VendorCheckPage = lazyPage(() => import('./pages/VendorCheckPage.tsx'))
const StudioPage = lazyPage(() => import('./pages/StudioPage.tsx'))
const CareGuidesPage = lazyPage(() => import('./pages/CareGuidesPage.tsx'))
const TakeOverChecksPage = lazyPage(() => import('./pages/TakeOverChecksPage.tsx'))
const LeaveChecksPage = lazyPage(() => import('./pages/LeaveChecksPage.tsx'))
const WorkStandardsPage = lazyPage(() => import('./pages/WorkStandardsPage.tsx'))
const PhotoListsPage = lazyPage(() => import('./pages/PhotoListsPage.tsx'))
const TodoTemplatesPage = lazyPage(() => import('./pages/TodoTemplatesPage.tsx'))
const ChangeOrderPage = lazyPage(() => import('./pages/ChangeOrderPage.tsx'))
const LineChatPage = lazyPage(() => import('./pages/LineChatPage.tsx'))
const SettlementPage = lazyPage(() => import('./pages/SettlementPage.tsx'))
const MeasurementsPage = lazyPage(() => import('./pages/MeasurementsPage.tsx'))
const QuotePage = lazyPage(() => import('./pages/QuotePage.tsx'))
const QuoteTrialPage = lazyPage(() => import('./pages/QuoteTrialPage.tsx'))
const ProposalPage = lazyPage(() => import('./pages/ProposalPage.tsx'))
const ProposalPresentPage = lazyPage(() => import('./pages/ProposalPresentPage.tsx'))
const ConstructionContractPage = lazyPage(() => import('./pages/ConstructionContractPage.tsx'))
const DesignAgreementPage = lazyPage(() => import('./pages/DesignAgreementPage.tsx'))
const EstimatePage = lazyPage(() => import('./pages/EstimatePage.tsx'))
const NeedsPage = lazyPage(() => import('./pages/NeedsPage.tsx'))
const OutletsPage = lazyPage(() => import('./pages/OutletsPage.tsx'))
const LightsPage = lazyPage(() => import('./pages/LightsPage.tsx'))
const DoorsPage = lazyPage(() => import('./pages/DoorsPage.tsx'))
const AirconsPage = lazyPage(() => import('./pages/AirconsPage.tsx'))
const CabinetsPage = lazyPage(() => import('./pages/CabinetsPage.tsx'))
const StoragePage = lazyPage(() => import('./pages/StoragePage.tsx'))
const SurfacesPage = lazyPage(() => import('./pages/SurfacesPage.tsx'))
const FinalDesignPage = lazyPage(() => import('./pages/FinalDesignPage.tsx'))
const HandbookPage = lazyPage(() => import('./pages/HandbookPage.tsx'))
const MeetingAgendaPage = lazyPage(() => import('./pages/MeetingAgendaPage.tsx'))
const FirstMeetingPage = lazyPage(() => import('./pages/FirstMeetingPage.tsx'))
const DrawingPinsPage = lazyPage(() => import('./pages/DrawingPinsPage.tsx'))
const DrawingSheetPage = lazyPage(() => import('./pages/DrawingSheetPage.tsx'))
const SiteLogFormPage = lazyPage(() => import('./pages/SiteLogFormPage.tsx'))
const SearchPage = lazyPage(() => import('./pages/SearchPage.tsx'))
const ClientIntakesPage = lazyPage(() => import('./pages/ClientIntakesPage.tsx'))
const FeedbackPage = lazyPage(() => import('./pages/FeedbackPage.tsx'))
const DaysAwayPage = lazyPage(() => import('./pages/DaysAwayPage.tsx'))
const ProblemReportsPage = lazyPage(() => import('./pages/ProblemReportsPage.tsx'))
const StopNoticesPage = lazyPage(() => import('./pages/StopNoticesPage.tsx'))
const BankReconcilePage = lazyPage(() => import('./pages/BankReconcilePage.tsx'))
const MaterialsPage = lazyPage(() => import('./pages/MaterialsPage.tsx'))
const MaterialBoardPage = lazyPage(() => import('./pages/MaterialBoardPage.tsx'))
const BorrowedSamplesPage = lazyPage(() => import('./pages/BorrowedSamplesPage.tsx'))
const MaterialPage = lazyPage(() => import('./pages/MaterialPage.tsx'))
const InspirationsPage = lazyPage(() => import('./pages/InspirationsPage.tsx'))
const InspirationAddPage = lazyPage(() => import('./pages/InspirationAddPage.tsx'))
const PortfolioPages = lazyPage(() => import('./pages/PortfolioPages.tsx'))
const PhotoSpotPages = lazyPage(() => import('./pages/PhotoSpotPages.tsx'))
const PunchWalkPages = lazyPage(() => import('./pages/PunchWalkPages.tsx'))
const FurnishingsPage = lazyPage(() => import('./pages/FurnishingsPage.tsx'))
const SpacesPage = lazyPage(() => import('./pages/SpacesPage.tsx'))
const WeeklyReportPage = lazyPage(() => import('./pages/WeeklyReportPage.tsx'))
const CaseHistoryPage = lazyPage(() => import('./pages/CaseHistoryPage.tsx'))
const CaseLookbackPage = lazyPage(() => import('./pages/CaseLookbackPage.tsx'))
const NeighborNoticePage = lazyPage(() => import('./pages/NeighborNoticePage.tsx'))
const SiteWallPage = lazyPage(() => import('./pages/SiteWallPage.tsx'))
const SiteVisitPage = lazyPage(() => import('./pages/SiteVisitPage.tsx'))
const WrapUpPage = lazyPage(() => import('./pages/WrapUpPage.tsx'))
const ShowroomPage = lazyPage(() => import('./pages/ShowroomPage.tsx'))
const SiteMaterialsPage = lazyPage(() => import('./pages/SiteMaterialsPage.tsx'))

const designerPages = [CaseFormPage, CatalogPage, PriceCheckPage, SchedulePage, CrewWeekPage, HalfYearPage, DesignBoardPage, StandInPage, CrewsPage, ReceivablesPage, PayCrewsPage, LaborReceiptPage, VendorCheckPage, MonthlyReportPage, TaxPeriodPage, AnnualSummaryPage, PayeeAnnualPage, YearEndCheckPage, CashFlowPage, StudioCostsPage, YearGoalPage, StudioPage, CareGuidesPage, PhotoListsPage, WorkStandardsPage, TakeOverChecksPage, LeaveChecksPage, TodoTemplatesPage, ChangeOrderPage, LineChatPage, SettlementPage, MeasurementsPage, QuotePage, QuoteTrialPage, ProposalPage, ProposalPresentPage, DesignAgreementPage, ConstructionContractPage, EstimatePage, NeedsPage, OutletsPage, LightsPage, DoorsPage, AirconsPage, CabinetsPage, StoragePage, SurfacesPage, FurnishingsPage, SpacesPage, FinalDesignPage, HandbookPage, MeetingAgendaPage, FirstMeetingPage, DrawingPinsPage, DrawingSheetPage, SiteLogFormPage, SearchPage, ClientIntakesPage, FeedbackPage, StopNoticesPage, ProblemReportsPage, DaysAwayPage, BankReconcilePage, SiteMaterialsPage, MaterialsPage, MaterialBoardPage, BorrowedSamplesPage, MaterialPage, InspirationsPage, InspirationAddPage, PortfolioPages, PhotoSpotPages, WeeklyReportPage, PunchWalkPages, CaseHistoryPage, CaseLookbackPage, SiteWallPage, NeighborNoticePage, SiteVisitPage, WrapUpPage, ShowroomPage]

export async function preloadDesignerPages() {
  void setUpOffline()
  const { lazyCaseTabs, TodoTemplateSheet } = await loadCaseTabList()
  void oneAtATime([CaseDetailPage, CaseListPage, RoundBar, QuickCaptureSheet, TodoTemplateSheet, ...lazyCaseTabs, ...designerPages].map((page) => page.preload))
}

export const designerRoutes = (
  <>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId/change-orders/new" element={<ChangeOrderPage />} />
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId/site-logs/:logId/edit" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId/spots/*" element={<PhotoSpotPages />} />
          <Route path="/cases/:caseId/walk/*" element={<PunchWalkPages />} />
          <Route path="/cases/:caseId/weekly" element={<WeeklyReportPage />} />
          <Route path="/cases/:caseId/history" element={<CaseHistoryPage />} />
          <Route path="/cases/:caseId/lookback" element={<CaseLookbackPage />} />
          <Route path="/cases/:caseId/wall" element={<SiteWallPage />} />
          <Route path="/cases/:caseId/notice" element={<NeighborNoticePage />} />
          <Route path="/cases/:caseId/site-visit" element={<SiteVisitPage />} />
          <Route path="/cases/:caseId/showroom" element={<ShowroomPage />} />
          <Route path="/site-visit" element={<SiteVisitPage />} />
          <Route path="/wrap-up" element={<WrapUpPage />} />
          <Route path="/cases/:caseId/line" element={<LineChatPage />} />
          <Route path="/cases/:caseId/settlement" element={<SettlementPage />} />
          <Route path="/cases/:caseId/measurements" element={<MeasurementsPage />} />
          <Route path="/cases/:caseId/estimate" element={<EstimatePage />} />
          <Route path="/quotes/:quoteId" element={<QuotePage />} />
          <Route path="/quotes/:quoteId/trial" element={<QuoteTrialPage />} />
          <Route path="/proposals/:proposalId" element={<ProposalPage />} />
          <Route path="/proposals/:proposalId/present" element={<ProposalPresentPage />} />
          <Route path="/cases/:caseId/needs" element={<NeedsPage />} />
          <Route path="/cases/:caseId/outlets" element={<OutletsPage />} />
          <Route path="/cases/:caseId/lights" element={<LightsPage />} />
          <Route path="/cases/:caseId/doors" element={<DoorsPage />} />
          <Route path="/cases/:caseId/aircons" element={<AirconsPage />} />
          <Route path="/cases/:caseId/cabinets" element={<CabinetsPage />} />
          <Route path="/cases/:caseId/storage" element={<StoragePage />} />
          <Route path="/cases/:caseId/surfaces" element={<SurfacesPage />} />
          <Route path="/cases/:caseId/furnishings" element={<FurnishingsPage />} />
          <Route path="/cases/:caseId/spaces/:space?" element={<SpacesPage />} />
          <Route path="/cases/:caseId/final" element={<FinalDesignPage />} />
          <Route path="/cases/:caseId/handbook" element={<HandbookPage />} />
          <Route path="/cases/:caseId/agenda" element={<MeetingAgendaPage />} />
          <Route path="/cases/:caseId/first-meeting/:view?" element={<FirstMeetingPage />} />
          <Route path="/cases/:caseId/drawings/:groupId" element={<DrawingSheetPage />} />
          <Route path="/cases/:caseId/drawings/:groupId/pins" element={<DrawingPinsPage />} />
          <Route path="/construction-contracts/:contractId" element={<ConstructionContractPage />} />
          <Route path="/design-agreements/:agreementId" element={<DesignAgreementPage />} />
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/catalog/price-check" element={<PriceCheckPage />} />
          <Route path="/catalog/materials" element={<MaterialsPage />} />
          <Route path="/cases/:caseId/board" element={<MaterialBoardPage />} />
          <Route path="/catalog/materials/board" element={<MaterialBoardPage />} />
          <Route path="/catalog/materials/samples" element={<BorrowedSamplesPage />} />
          <Route path="/catalog/materials/new" element={<MaterialPage key="new" />} />
          <Route path="/catalog/materials/:materialId" element={<MaterialPage />} />
          <Route path="/catalog/inspiration" element={<InspirationsPage />} />
          <Route path="/catalog/inspiration/new" element={<InspirationAddPage />} />
          <Route path="/catalog/portfolio/*" element={<PortfolioPages />} />
          <Route path="/money" element={<ReceivablesPage />} />
          <Route path="/money/pay" element={<PayCrewsPage />} />
          <Route path="/money/vendors" element={<VendorCheckPage />} />
          <Route path="/money/labor-receipts/:receiptId" element={<LaborReceiptPage />} />
          <Route path="/money/report" element={<MonthlyReportPage />} />
          <Route path="/money/tax" element={<TaxPeriodPage />} />
          <Route path="/money/year" element={<AnnualSummaryPage />} />
          <Route path="/money/payees" element={<PayeeAnnualPage />} />
          <Route path="/money/year-end" element={<YearEndCheckPage />} />
          <Route path="/money/cash-flow" element={<CashFlowPage />} />
          <Route path="/money/goal" element={<YearGoalPage />} />
          <Route path="/money/studio-costs" element={<StudioCostsPage />} />
          <Route path="/money/reconcile" element={<BankReconcilePage />} />
          <Route path="/schedule" element={<SchedulePage />} />
          <Route path="/schedule/week" element={<CrewWeekPage />} />
          <Route path="/design-board" element={<DesignBoardPage />} />
          <Route path="/schedule/half-year" element={<HalfYearPage />} />
          <Route path="/schedule/:visitId/stand-in" element={<StandInPage />} />
          <Route path="/materials" element={<SiteMaterialsPage />} />
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
          <Route path="/studio/care-guides" element={<CareGuidesPage />} />
          <Route path="/studio/work-standards" element={<WorkStandardsPage />} />
          <Route path="/studio/take-over-checks" element={<TakeOverChecksPage />} />
          <Route path="/studio/leave-checks" element={<LeaveChecksPage />} />
          <Route path="/studio/photo-lists" element={<PhotoListsPage />} />
          <Route path="/studio/todo-templates" element={<TodoTemplatesPage />} />
          <Route path="/studio/stop-notices" element={<StopNoticesPage />} />
          <Route path="/studio/problem-reports" element={<ProblemReportsPage />} />
          <Route path="/studio/days-away" element={<DaysAwayPage />} />
          <Route path="/studio/:part?" element={<StudioPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/intakes" element={<ClientIntakesPage />} />
          <Route path="/feedback" element={<FeedbackPage />} />
  </>
)
