package httpapi

import "net/http"

var designerPageSources = map[string]string{
	"/cases/new":                              "src/pages/CaseFormPage.tsx",
	"/cases/{caseId}/edit":                    "src/pages/CaseFormPage.tsx",
	"/cases/{caseId}/change-orders/new":       "src/pages/ChangeOrderPage.tsx",
	"/cases/{caseId}/site-logs/new":           "src/pages/SiteLogFormPage.tsx",
	"/cases/{caseId}/site-logs/{logId}/edit":  "src/pages/SiteLogFormPage.tsx",
	"/cases/{caseId}/spots/{rest...}":         "src/pages/PhotoSpotPages.tsx",
	"/cases/{caseId}/walk/{rest...}":          "src/pages/PunchWalkPages.tsx",
	"/cases/{caseId}/weekly":                  "src/pages/WeeklyReportPage.tsx",
	"/cases/{caseId}/history":                 "src/pages/CaseHistoryPage.tsx",
	"/cases/{caseId}/lookback":                "src/pages/CaseLookbackPage.tsx",
	"/cases/{caseId}/wall":                    "src/pages/SiteWallPage.tsx",
	"/cases/{caseId}/site-visit":              "src/pages/SiteVisitPage.tsx",
	"/cases/{caseId}/showroom":                "src/pages/ShowroomPage.tsx",
	"/site-visit":                             "src/pages/SiteVisitPage.tsx",
	"/cases/{caseId}/line":                    "src/pages/LineChatPage.tsx",
	"/cases/{caseId}/settlement":              "src/pages/SettlementPage.tsx",
	"/cases/{caseId}/measurements":            "src/pages/MeasurementsPage.tsx",
	"/cases/{caseId}/estimate":                "src/pages/EstimatePage.tsx",
	"/quotes/{quoteId}":                       "src/pages/QuotePage.tsx",
	"/quotes/{quoteId}/trial":                 "src/pages/QuoteTrialPage.tsx",
	"/proposals/{proposalId}":                 "src/pages/ProposalPage.tsx",
	"/proposals/{proposalId}/present":         "src/pages/ProposalPresentPage.tsx",
	"/cases/{caseId}/needs":                   "src/pages/NeedsPage.tsx",
	"/cases/{caseId}/outlets":                 "src/pages/OutletsPage.tsx",
	"/cases/{caseId}/lights":                  "src/pages/LightsPage.tsx",
	"/cases/{caseId}/cabinets":                "src/pages/CabinetsPage.tsx",
	"/cases/{caseId}/surfaces":                "src/pages/SurfacesPage.tsx",
	"/cases/{caseId}/furnishings":             "src/pages/FurnishingsPage.tsx",
	"/cases/{caseId}/spaces":                  "src/pages/SpacesPage.tsx",
	"/cases/{caseId}/spaces/{space}":          "src/pages/SpacesPage.tsx",
	"/cases/{caseId}/final":                   "src/pages/FinalDesignPage.tsx",
	"/cases/{caseId}/agenda":                  "src/pages/MeetingAgendaPage.tsx",
	"/cases/{caseId}/first-meeting":           "src/pages/FirstMeetingPage.tsx",
	"/cases/{caseId}/first-meeting/{view}":    "src/pages/FirstMeetingPage.tsx",
	"/cases/{caseId}/drawings/{groupId}":      "src/pages/DrawingSheetPage.tsx",
	"/cases/{caseId}/drawings/{groupId}/pins": "src/pages/DrawingPinsPage.tsx",
	"/construction-contracts/{contractId}":    "src/pages/ConstructionContractPage.tsx",
	"/design-agreements/{agreementId}":        "src/pages/DesignAgreementPage.tsx",
	"/change-orders/{orderId}":                "src/pages/ChangeOrderPage.tsx",
	"/catalog":                                "src/pages/CatalogPage.tsx",
	"/catalog/price-check":                    "src/pages/PriceCheckPage.tsx",
	"/wrap-up":                                "src/pages/WrapUpPage.tsx",
	"/catalog/materials":                      "src/pages/MaterialsPage.tsx",
	"/cases/{caseId}/board":                   "src/pages/MaterialBoardPage.tsx",
	"/catalog/materials/board":                "src/pages/MaterialBoardPage.tsx",
	"/catalog/materials/samples":              "src/pages/BorrowedSamplesPage.tsx",
	"/catalog/materials/new":                  "src/pages/MaterialPage.tsx",
	"/catalog/materials/{materialId}":         "src/pages/MaterialPage.tsx",
	"/catalog/inspiration":                    "src/pages/InspirationsPage.tsx",
	"/catalog/inspiration/new":                "src/pages/InspirationAddPage.tsx",
	"/catalog/portfolio/{rest...}":            "src/pages/PortfolioPages.tsx",
	"/money":                                  "src/pages/ReceivablesPage.tsx",
	"/money/pay":                              "src/pages/PayCrewsPage.tsx",
	"/money/vendors":                          "src/pages/VendorCheckPage.tsx",
	"/money/labor-receipts/{receiptId}":       "src/pages/LaborReceiptPage.tsx",
	"/money/report":                           "src/pages/MonthlyReportPage.tsx",
	"/money/tax":                              "src/pages/TaxPeriodPage.tsx",
	"/money/year":                             "src/pages/AnnualSummaryPage.tsx",
	"/money/payees":                           "src/pages/PayeeAnnualPage.tsx",
	"/money/year-end":                         "src/pages/YearEndCheckPage.tsx",
	"/money/cash-flow":                        "src/pages/CashFlowPage.tsx",
	"/money/studio-costs":                     "src/pages/StudioCostsPage.tsx",
	"/money/reconcile":                        "src/pages/BankReconcilePage.tsx",
	"/schedule":                               "src/pages/SchedulePage.tsx",
	"/schedule/week":                          "src/pages/CrewWeekPage.tsx",
	"/schedule/half-year":                     "src/pages/HalfYearPage.tsx",
	"/schedule/{visitId}/stand-in":            "src/pages/StandInPage.tsx",
	"/materials":                              "src/pages/SiteMaterialsPage.tsx",
	"/crews":                                  "src/pages/CrewsPage.tsx",
	"/crews/{crewId}":                         "src/pages/CrewsPage.tsx",
	"/studio/care-guides":                     "src/pages/CareGuidesPage.tsx",
	"/studio/work-standards":                  "src/pages/WorkStandardsPage.tsx",
	"/studio/photo-lists":                     "src/pages/PhotoListsPage.tsx",
	"/studio/todo-templates":                  "src/pages/TodoTemplatesPage.tsx",
	"/studio/stop-notices":                    "src/pages/StopNoticesPage.tsx",
	"/studio":                                 "src/pages/StudioPage.tsx",
	"/studio/{part}":                          "src/pages/StudioPage.tsx",
	"/search":                                 "src/pages/SearchPage.tsx",
	"/intakes":                                "src/pages/ClientIntakesPage.tsx",
	"/feedback":                               "src/pages/FeedbackPage.tsx",
}

var designerPagePatterns = func() *http.ServeMux {
	mux := http.NewServeMux()
	for pattern := range designerPageSources {
		mux.Handle(pattern, http.NotFoundHandler())
	}
	return mux
}()

func designerPageSource(r *http.Request) string {
	_, pattern := designerPagePatterns.Handler(r)
	return designerPageSources[pattern]
}
