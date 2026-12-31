package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type quoteItemsRequest struct {
	Items    []domain.LineItem `json:"items"`
	Terms    *string           `json:"terms"`
	Discount *int64            `json:"discount"`
	TaxRate  *int              `json:"taxRate"`

	ApplyDesignCredit *bool    `json:"applyDesignCredit"`
	Exclusions        []string `json:"exclusions"`

	LeftOut []domain.LeftOutItem `json:"leftOut"`
}

type paymentsRequest struct {
	Milestones []store.MilestoneInput `json:"milestones"`
}

type paymentsResponse struct {
	Milestones []store.PaymentMilestone `json:"milestones"`
	Suggested  []store.MilestoneInput   `json:"suggested"`
	DesignFees []store.PaymentMilestone `json:"designFees"`

	Advances         []store.PaymentMilestone `json:"advances"`
	UnbilledAdvances []store.Expense          `json:"unbilledAdvances"`
	TriggerTrades    []string                 `json:"triggerTrades"`
	ExtraRevision    *store.ExtraRevision     `json:"extraRevision,omitempty"`

	SplitBase store.MilestoneSplitBase `json:"splitBase"`
	Outlook   store.PaymentOutlook     `json:"outlook"`

	Reconciliation *domain.InstallmentReconciliation `json:"reconciliation,omitempty"`
}

type receiptNoRequest struct {
	ReceiptNo string `json:"receiptNo"`
}

type updateCaseRequest struct {
	store.CaseInput
	FinishChangeReason string `json:"finishChangeReason"`
}

type createQuoteRequest struct {
	CopyFromQuoteID        int64 `json:"copyFromQuoteId"`
	IncludeApprovedChanges bool  `json:"includeApprovedChanges"`
}

type shareLinkResponse struct {
	Token string `json:"token"`
}

func (a *api) registerDesigner(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases":                                   a.listCases,
		"GET /api/activity":                                a.listActivity,
		"GET /api/archived-replies":                        a.listArchivedReplies,
		"GET /api/receivables":                             a.receivablesOverview,
		"GET /api/features-in-use":                         a.featuresInUse,
		"GET /api/studio":                                  a.getStudio,
		"GET /api/studio/next-quote":                       a.nextQuoteTerms,
		"GET /api/holiday-coverage":                        a.holidayCoverage,
		"GET /api/export":                                  a.exportAll,
		"GET /api/backup-status":                           a.backupStatus,
		"GET /api/ledger.csv":                              a.exportLedger,
		"GET /api/uninvoiced-payments":                     a.listUninvoicedPayments,
		"GET /api/reports/monthly":                         a.monthlyReport,
		"GET /api/reports/tax-period":                      a.taxPeriodReport,
		"GET /api/reports/tax-period.csv":                  a.exportTaxPeriod,
		"GET /api/reports/annual":                          a.annualSummary,
		"GET /api/reports/annual.csv":                      a.exportAnnualSummary,
		"GET /api/reports/payees":                          a.payeeAnnual,
		"GET /api/reports/payees.csv":                      a.exportPayeeAnnual,
		"GET /api/reports/year-end":                        a.yearEndCheck,
		"GET /api/reports/accepted-margins.csv":            a.exportAcceptedMargins,
		"GET /api/cash-flow":                               a.cashFlow,
		"GET /api/workload":                                a.workload,
		"GET /api/year-goal":                               a.yearGoal,
		"PUT /api/year-goal":                               a.saveYearGoal,
		"PUT /api/cash-balance":                            a.saveCashBalance,
		"GET /api/studio-costs":                            a.listStudioCosts,
		"POST /api/studio-costs":                           a.createStudioCost,
		"PUT /api/studio-costs/{id}":                       listInput(a.store.UpdateStudioCost),
		"DELETE /api/studio-costs/{id}":                    listAction(a.store.DeleteStudioCost),
		"PUT /api/studio-costs/{id}/months/{month}":        a.setStudioCostMonth,
		"POST /api/bank-statements/match":                  a.matchBankStatement,
		"POST /api/bank-statements/match-expenses":         a.matchExpenseStatement,
		"POST /api/auth/logout-all":                        a.logoutAll,
		"PUT /api/studio":                                  a.saveStudio,
		"PATCH /api/studio":                                a.updateStudio,
		"POST /api/cases":                                  a.createCase,
		"GET /api/cases/{id}":                              a.getCase,
		"PUT /api/cases/{id}":                              a.updateCase,
		"GET /api/cases/{id}/final-design":                 listAction(a.store.CaseFinalDesign),
		"GET /api/cases/{id}/handbook":                     listAction(a.store.Handbook),
		"PUT /api/cases/{id}/handbook":                     listInput(a.store.ChooseHandbook),
		"POST /api/cases/{id}/handbook/issue":              listInput(a.store.IssueHandbook),
		"GET /api/cases/{id}/link-opens":                   a.listLinkOpens,
		"GET /api/cases/{id}/link-states":                  a.listLinkStates,
		"DELETE /api/cases/{id}":                           a.deleteCase,
		"GET /api/cases/{id}/export":                       a.exportCase,
		"GET /api/cases/{id}/finish-changes":               a.listFinishChanges,
		"GET /api/cases/{id}/photos.zip":                   a.exportCasePhotos,
		"PUT /api/cases/{id}/construction-finished":        a.setConstructionFinished,
		"POST /api/cases/{id}/no-visit-needed":             a.setNoVisitNeeded,
		"PUT /api/cases/{id}/design-stage/skipped":         a.setDesignStageSkipped,
		"GET /api/cases/{id}/design-overview":              listAction(a.store.CaseDesignOverview),
		"GET /api/cases/{id}/history":                      listAction(a.store.CaseHistory),
		"GET /api/cases/{id}/lookback":                     listAction(a.store.CaseLookback),
		"POST /api/cases/{id}/lookback/learn":              listInput(a.store.LearnCosts),
		"POST /api/cases/{id}/lookback/unlearn":            listInput(a.store.UnlearnCosts),
		"GET /api/cases/{id}/cover":                        listAction(a.store.CaseCoverChoices),
		"PUT /api/cases/{id}/cover":                        a.setCaseCover,
		"GET /api/cases/{id}/client-photo":                 listAction(a.store.ClientPhotoChoices),
		"PUT /api/cases/{id}/client-photo":                 listInput(a.store.SetClientPhoto),
		"PUT /api/cases/{id}/client-cover":                 listInput(a.store.SetClientCover),
		"POST /api/cases/{id}/archive":                     a.archiveCase,
		"POST /api/cases/{id}/unarchive":                   a.unarchiveCase,
		"GET /api/catalog":                                 a.listCatalog,
		"POST /api/catalog":                                a.createCatalogItem,
		"POST /api/catalog/starter":                        a.addStarterCatalog,
		"DELETE /api/catalog/unpriced":                     a.deleteUnpricedCatalog,
		"POST /api/catalog/price-adjust/preview":           a.previewCatalogPriceAdjust,
		"POST /api/catalog/price-adjust":                   a.adjustCatalogPrices,
		"GET /api/catalog/price-adjust":                    a.lastCatalogAdjustment,
		"POST /api/catalog/price-adjust/{id}/undo":         listAction(a.store.UndoCatalogAdjustment),
		"POST /api/catalog/price-check":                    inputAction(a.store.CheckCatalogPrices),
		"POST /api/catalog/price-check/quotes":             inputAction(a.store.RepriceQuotes),
		"PUT /api/catalog/{id}":                            a.updateCatalogItem,
		"DELETE /api/catalog/{id}":                         a.deleteCatalogItem,
		"GET /api/cases/{id}/quotes":                       a.listQuotes,
		"POST /api/cases/{id}/quotes":                      a.createQuote,
		"GET /api/cases/{id}/quote-sources":                a.listQuoteSources,
		"GET /api/cases/{id}/quote-sources/{quoteId}":      a.getPastQuote,
		"GET /api/quotes/{id}":                             a.getQuote,
		"PUT /api/quotes/{id}":                             a.updateQuote,
		"POST /api/quotes/{id}/send":                       a.sendQuote,
		"GET /api/quotes/{id}/quote.xlsx":                  a.exportQuoteXLSX,
		"POST /api/quotes/{id}/withdraw":                   a.withdrawQuote,
		"POST /api/quotes/{id}/next-version":               a.reviseQuote,
		"DELETE /api/quotes/{id}":                          a.dropQuoteRevision,
		"PUT /api/quotes/{id}/valid-until":                 a.setQuoteValidUntil,
		"POST /api/quotes/{id}/reminded":                   a.recordQuoteReminder,
		"DELETE /api/quotes/{id}/area-check":               a.dismissQuoteAreaCheck,
		"GET /api/quotes/{id}/usual-items":                 a.quoteUsualItems,
		"POST /api/quotes/{id}/unneeded-items":             a.markQuoteItemsUnneeded,
		"PUT /api/cases/{id}/client-limit":                 a.setClientLimit,
		"GET /api/cases/{id}/later-items":                  a.laterItems,
		"POST /api/cases/{id}/later-items":                 a.postponeItems,
		"DELETE /api/cases/{id}/later-items/{key}":         a.dropLaterItem,
		"GET /api/cases/{id}/change-orders":                a.listChangeOrders,
		"GET /api/cases/{id}/change-order-billing-preview": a.previewChangeOrderBilling,
		"POST /api/cases/{id}/change-orders":               a.createChangeOrder,
		"GET /api/change-orders/{id}":                      a.getChangeOrder,
		"PUT /api/change-orders/{id}":                      a.updateChangeOrder,
		"DELETE /api/change-orders/{id}":                   a.deleteChangeOrder,
		"GET /api/change-orders/{id}/change-order.xlsx":    a.exportChangeOrderXLSX,
		"POST /api/change-orders/{id}/send":                a.sendChangeOrder,
		"POST /api/change-orders/{id}/withdraw":            a.withdrawChangeOrder,
		"POST /api/change-orders/{id}/revise":              a.reviseChangeOrder,
		"POST /api/change-orders/{id}/shift-settled":       a.settleChangeOrderShift,
		"POST /api/change-orders/{id}/park":                a.parkChangeOrder,
		"POST /api/change-orders/{id}/reminded":            a.recordChangeOrderReminder,
		"GET /api/cases/{id}/payments":                     a.listPayments,
		"PUT /api/cases/{id}/payments":                     a.replacePayments,
		"PUT /api/cases/{id}/payment-outlook":              a.setPaymentOutlook,
		"GET /api/cases/{id}/cash-gap":                     a.caseCashGap,
		"PUT /api/cases/{id}/installment-terms":            a.changeInstallmentTerms,
		"POST /api/payments/{id}/request":                  a.requestPayment,
		"PUT /api/payments/{id}/due-on":                    a.setPaymentDue,
		"POST /api/payments/{id}/withdraw":                 a.withdrawPaymentRequest,
		"POST /api/payments/{id}/reminded":                 a.recordPaymentReminder,
		"POST /api/cases/{id}/design-fees":                 a.addDesignFee,
		"POST /api/cases/{id}/advances":                    a.billAdvances,
		"DELETE /api/payments/{id}":                        a.deleteMilestone,
		"POST /api/payments/{id}/paid":                     a.markPaid,
		"POST /api/payments/{id}/waive-shortfall":          a.waiveShortfall,
		"PUT /api/payments/{id}/receipt-no":                a.setReceiptNo,
		"PUT /api/payment-records/{id}":                    a.updatePaymentRecord,
		"POST /api/payment-records/{id}/delete":            a.deletePaymentRecord,
		"POST /api/payments/{id}/receipt-link":             a.receiptLink,
		"PUT /api/payments/{id}/retention":                 a.setRetention,
		"PUT /api/payments/{id}/trigger":                   a.setMilestoneTrigger,
		"GET /api/cases/{id}/site-logs":                    a.listSiteLogs,
		"GET /api/cases/{id}/stop-days":                    a.listStopDays,
		"POST /api/cases/{id}/site-logs":                   a.createSiteLog,
		"PUT /api/site-logs/{id}":                          a.updateSiteLog,
		"DELETE /api/site-logs/{id}":                       a.deleteSiteLog,
		"POST /api/cases/{id}/photos":                      a.uploadPhoto,
		"GET /api/photos/{id}":                             a.getPhoto,
		"GET /api/signatures/{kind}/{id}":                  a.getSignature,
		"POST /api/cases/{id}/progress-link":               a.progressLink,
		"GET /api/cases/{id}/client-todos":                 a.listClientTodos,
		"DELETE /api/share-links/{token}":                  a.revokeShareLink,
		"POST /api/share-links/{token}/sent":               a.recordShareLinkSent,
		"DELETE /api/share-links/{token}/sent":             a.takeBackShareLinkSent,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	a.registerPunch(mux)
	a.registerAcceptance(mux)
	a.registerLeftoverVisits(mux)
	a.registerPeerShare(mux)
	a.registerSiteWall(mux)
	a.registerNeighborNotice(mux)
	a.registerRepairs(mux)
	a.registerDefectReports(mux)
	a.registerClientRequests(mux)
	a.registerCrewRequests(mux)
	a.registerCrewIssues(mux)
	a.registerDesignSteps(mux)
	a.registerCrewPhotoItems(mux)
	a.registerWorkStandards(mux)
	a.registerTakeOver(mux)
	a.registerLeaveSite(mux)
	a.registerCrewClaims(mux)
	a.registerCrewPrices(mux)
	a.registerCrewStandIns(mux)
	a.registerPhoneAgreements(mux)
	a.registerCaseKeys(mux)
	a.registerMoveIn(mux)
	a.registerArrangements(mux)
	a.registerFurnishings(mux)
	a.registerDrawingSet(mux)
	a.registerTransferReports(mux)
	a.registerCrewShare(mux)
	a.registerShareCalendar(mux)
	a.registerCrewStatementShare(mux)
	a.registerCrewScheduleShare(mux)
	a.registerDocuments(mux)
	a.registerPlanPins(mux)
	a.registerDrawingReviews(mux)
	a.registerMeetings(mux)
	a.registerProposals(mux)
	a.registerDesignAgreements(mux)
	a.registerConstructionContracts(mux)
	a.registerEstimates(mux)
	a.registerNeeds(mux)
	a.registerOutlets(mux)
	a.registerCabinets(mux)
	a.registerLights(mux)
	a.registerDoors(mux)
	a.registerAircons(mux)
	mux.HandleFunc("GET /api/cases/{id}/spaces", a.requireDesigner(listAction(a.store.CaseSpaces)))
	mux.HandleFunc("GET /api/cases/{id}/rooms", a.requireDesigner(listAction(a.store.CaseRooms)))
	mux.HandleFunc("GET /api/cases/{id}/surfaces", a.requireDesigner(listAction(a.store.CaseSurfaces)))
	mux.HandleFunc("PUT /api/cases/{id}/surfaces", a.requireDesigner(listInput(a.store.SaveSurfaces)))
	a.registerTodos(mux)
	a.registerAppointments(mux)
	a.registerClientItems(mux)
	a.registerMaterialOrders(mux)
	a.registerMaterials(mux)
	a.registerInspirations(mux)
	a.registerBorrowedSamples(mux)
	a.registerProblemReports(mux)
	a.registerPortfolio(mux)
	a.registerClientFeedback(mux)
	a.registerHandover(mux)
	a.registerInvoiceInfo(mux)
	a.registerBeforeAfter(mux)
	a.registerPhotoSpots(mux)
	mux.HandleFunc("GET /api/cases/{id}/site-visit", a.requireDesigner(listAction(a.store.SiteVisit)))
	a.registerPhotoDimensions(mux)
	a.registerWeeklyReports(mux)
	a.registerSelections(mux)
	a.registerExpenses(mux)
	a.registerPayouts(mux)
	a.registerVendorChecks(mux)
	a.registerLaborReceipts(mux)
	a.registerQuickRecords(mux)
	a.registerDeposits(mux)
	a.registerSchedule(mux)
	a.registerSiteLogPhrases(mux)
	a.registerQuoteBundles(mux)
	a.registerWarrantyItems(mux)
	a.registerWarrantyCheckin(mux)
	a.registerMeasurements(mux)
	a.registerCareGuides(mux)
	a.registerTodoTemplates(mux)
	a.registerCalendar(mux)
	a.registerCrewContacts(mux)
	a.registerCrewInsurance(mux)
	a.registerCrewNameDismissals(mux)
	a.registerTaskSnoozes(mux)
	a.registerSettlements(mux)
	a.registerSearch(mux)
	a.registerClientIntakes(mux)
	a.registerLeads(mux)
	a.registerDesignBoard(mux)
	a.registerStopNotices(mux)
	a.registerAwayPeriods(mux)
}

func respond[T any](w http.ResponseWriter, status int, value T, err error) {
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, status, value)
}

func (a *api) listCases(w http.ResponseWriter, r *http.Request) {
	cases, err := a.store.ListCasesWithProfit(r.Context(), r.URL.Query().Get("archived") == "true", a.countClientTodos)
	if cases == nil {
		cases = []store.CaseWithSummary{}
	}
	respond(w, http.StatusOK, cases, err)
}

func (a *api) createCase(w http.ResponseWriter, r *http.Request) {
	var input store.CaseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	c, err := a.store.CreateCase(r.Context(), input)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	withSummary, err := a.caseWithSummary(r.Context(), c.ID)
	respond(w, http.StatusCreated, withSummary, err)
}

func (a *api) archiveCase(w http.ResponseWriter, r *http.Request) {
	a.changeArchive(w, r, a.store.ArchiveCase)
}

func (a *api) unarchiveCase(w http.ResponseWriter, r *http.Request) {
	a.changeArchive(w, r, a.store.UnarchiveCase)
}

func (a *api) changeArchive(w http.ResponseWriter, r *http.Request, change func(context.Context, int64) (store.Case, error)) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if _, err := change(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	c, err := a.caseWithSummary(r.Context(), id)
	respond(w, http.StatusOK, c, err)
}

func (a *api) deleteCase(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteCase(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) getCase(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	c, err := a.caseWithSummary(r.Context(), id)
	respond(w, http.StatusOK, c, err)
}

func (a *api) updateCase(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input updateCaseRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.UpdateCase(r.Context(), id, input.CaseInput, input.FinishChangeReason); err != nil {
		writeStoreError(w, err)
		return
	}
	c, err := a.caseWithSummary(r.Context(), id)
	respond(w, http.StatusOK, c, err)
}

func (a *api) listCatalog(w http.ResponseWriter, r *http.Request) {
	if r.URL.Query().Get("all") == "true" {
		items, err := a.store.WholeCatalog(r.Context())
		respond(w, http.StatusOK, items, err)
		return
	}
	items, err := a.store.ListCatalog(r.Context(), r.URL.Query().Get("q"))
	respond(w, http.StatusOK, items, err)
}

func (a *api) createCatalogItem(w http.ResponseWriter, r *http.Request) {
	var input store.CatalogInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.CreateCatalogItem(r.Context(), input)
	respond(w, http.StatusCreated, item, err)
}

func (a *api) addStarterCatalog(w http.ResponseWriter, r *http.Request) {
	result, err := a.store.AddStarterCatalog(r.Context())
	respond(w, http.StatusOK, result, err)
}

func (a *api) deleteUnpricedCatalog(w http.ResponseWriter, r *http.Request) {
	result, err := a.store.DeleteUnusedUnpricedCatalog(r.Context())
	respond(w, http.StatusOK, result, err)
}

func (a *api) previewCatalogPriceAdjust(w http.ResponseWriter, r *http.Request) {
	var input store.CatalogPriceAdjustInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.PreviewCatalogPriceAdjust(r.Context(), input)
	respond(w, http.StatusOK, result, err)
}

func (a *api) adjustCatalogPrices(w http.ResponseWriter, r *http.Request) {
	var input store.CatalogPriceAdjustInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.AdjustCatalogPrices(r.Context(), input)
	respond(w, http.StatusOK, result, err)
}

func (a *api) lastCatalogAdjustment(w http.ResponseWriter, r *http.Request) {
	last, err := a.store.LastCatalogAdjustment(r.Context())
	respond(w, http.StatusOK, last, err)
}

func (a *api) updateCatalogItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CatalogInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.UpdateCatalogItem(r.Context(), id, input)
	respond(w, http.StatusOK, item, err)
}

func (a *api) deleteCatalogItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteCatalogItem(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) listQuotes(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quotes, err := a.store.ListQuotes(r.Context(), id)
	respond(w, http.StatusOK, quotes, err)
}

func (a *api) createQuote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request createQuoteRequest
	if r.ContentLength != 0 && !decodeJSON(w, r, &request) {
		return
	}
	quote, err := a.store.CreateQuote(r.Context(), id, store.QuoteCopy{FromQuoteID: request.CopyFromQuoteID, WithApprovedChanges: request.IncludeApprovedChanges})
	respond(w, http.StatusCreated, quote, err)
}

func (a *api) dismissQuoteAreaCheck(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quote, err := a.store.DismissQuoteAreaCheck(r.Context(), id)
	respond(w, http.StatusOK, quote, err)
}

func (a *api) listQuoteSources(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	sources, err := a.store.ListQuoteSources(r.Context(), id)
	respond(w, http.StatusOK, sources, err)
}

func (a *api) getPastQuote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quoteID, ok := pathID(w, r, "quoteId")
	if !ok {
		return
	}
	past, err := a.store.PastQuote(r.Context(), id, store.QuoteCopy{FromQuoteID: quoteID, WithApprovedChanges: r.URL.Query().Get("changes") == "true"})
	respond(w, http.StatusOK, past, err)
}

func (a *api) getQuote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quote, err := a.store.GetQuote(r.Context(), id)
	respond(w, http.StatusOK, quote, err)
}

func (a *api) updateQuote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request quoteItemsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	quote, err := a.store.UpdateQuoteItems(r.Context(), id, store.QuoteUpdate{
		Items: request.Items, Terms: request.Terms, Discount: request.Discount, TaxRate: request.TaxRate, ApplyDesignCredit: request.ApplyDesignCredit, Exclusions: request.Exclusions, LeftOut: request.LeftOut,
	})
	respond(w, http.StatusOK, quote, err)
}

func (a *api) sendQuote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quote, err := a.store.SendQuote(r.Context(), id)
	respond(w, http.StatusOK, quote, err)
}

func (a *api) recordQuoteReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quote, err := a.store.RecordQuoteReminder(r.Context(), id)
	respond(w, http.StatusOK, quote, err)
}

func (a *api) setQuoteValidUntil(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ValidUntilInput
	if !decodeJSON(w, r, &input) {
		return
	}
	quote, err := a.store.SetQuoteValidUntil(r.Context(), id, input)
	respond(w, http.StatusOK, quote, err)
}

func (a *api) reviseQuote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quote, err := a.store.ReviseQuote(r.Context(), id)
	respond(w, http.StatusCreated, quote, err)
}

func (a *api) dropQuoteRevision(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quote, err := a.store.DropQuoteRevision(r.Context(), id)
	respond(w, http.StatusOK, quote, err)
}

func (a *api) withdrawQuote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	quote, err := a.store.WithdrawQuote(r.Context(), id)
	respond(w, http.StatusOK, quote, err)
}

func (a *api) listChangeOrders(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	orders, err := a.store.ListChangeOrders(r.Context(), id)
	respond(w, http.StatusOK, orders, err)
}

func (a *api) previewChangeOrderBilling(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	query := r.URL.Query()
	amount, err := strconv.ParseInt(query.Get("amount"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "金額格式錯誤")
		return
	}
	var changeOrderID int64
	if raw := query.Get("changeOrderId"); raw != "" {
		if changeOrderID, err = strconv.ParseInt(raw, 10, 64); err != nil || changeOrderID <= 0 {
			writeError(w, http.StatusBadRequest, "invalid", "變更單編號格式錯誤")
			return
		}
	}
	preview, err := a.store.PreviewChangeOrderBilling(r.Context(), id, changeOrderID, amount, strings.TrimSpace(query.Get("title")))
	respond(w, http.StatusOK, preview, err)
}

func (a *api) createChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ChangeOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	order, err := a.store.CreateChangeOrder(r.Context(), id, input)
	respond(w, http.StatusCreated, order, err)
}

type designerChangeOrder struct {
	store.ChangeOrder
	CrewAsked *store.CrewCost         `json:"crewAsked,omitempty"`
	Shift     *store.ChangeOrderShift `json:"shift,omitempty"`
}

func (a *api) getChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.GetChangeOrder(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	view := designerChangeOrder{ChangeOrder: order}
	if order.Status == store.ChangeOrderDraft && len(order.Items) == 0 {
		view.CrewAsked, err = a.store.CrewCostOfOrder(r.Context(), id)
	}
	if order.Status == store.ChangeOrderApproved && order.ExtraDays > 0 {
		view.Shift, err = a.store.ChangeOrderShift(r.Context(), id)
	}
	respond(w, http.StatusOK, view, err)
}

func (a *api) settleChangeOrderShift(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.SettleChangeOrderShift(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) recordChangeOrderReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.RecordChangeOrderReminder(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) updateChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ChangeOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	order, err := a.store.UpdateChangeOrder(r.Context(), id, input)
	respond(w, http.StatusOK, order, err)
}

func (a *api) deleteChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteChangeOrder(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) sendChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.SendChangeOrder(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) withdrawChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.WithdrawChangeOrder(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) reviseChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.ReviseChangeOrder(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) parkChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.ParkChangeOrder(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) listPayments(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	c, err := a.store.GetCase(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	ctx := store.WithLoadedCase(r.Context(), c)
	a.respondPayments(w, r.WithContext(ctx), id, a.store.ListCaseMilestones)
}

func (a *api) respondPayments(w http.ResponseWriter, r *http.Request, caseID int64, readMilestones func(context.Context, int64) (store.CaseMilestones, error)) {
	var response paymentsResponse
	var all store.CaseMilestones
	var triggers store.MilestoneTriggers
	var deleted map[int64][]store.DeletedPayment
	var c store.Case
	var planned store.PlannedQuote
	var finalPayment int64
	err := a.store.Together(r.Context(),
		func(ctx context.Context) (err error) {
			if all, err = readMilestones(ctx, caseID); err != nil {
				return err
			}
			if slices.ContainsFunc(all.DesignFees, func(fee store.PaymentMilestone) bool { return fee.AgreementID != 0 }) {
				if response.ExtraRevision, err = a.store.NextExtraRevision(ctx, caseID); err != nil {
					return err
				}
			}
			if len(all.Payments) == 0 {
				finalPayment, err = a.store.SignedSettlementDue(ctx, caseID)
			}
			return err
		},
		readByID(&c, caseID, a.store.GetCase),
		readByID(&response.UnbilledAdvances, caseID, a.store.UnbilledAdvances),
		readByID(&planned, caseID, a.store.PlannedQuote),
		readByID(&triggers, caseID, a.store.CaseMilestoneTriggers),
		readByID(&response.TriggerTrades, caseID, a.store.ScheduledTrades),
		readByID(&deleted, caseID, a.store.DeletedPayments))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	response.SplitBase = planned.SplitBase()
	response.SplitBase.FinalPayment = finalPayment
	response.Reconciliation = planned.Reconcile(all.Payments)
	response.Suggested = response.SplitBase.Suggested()
	response.Milestones = store.WithDeletedPayments(triggers.AttachTo(all.Payments), deleted)
	response.Outlook = c.PaymentOutlook(response.Milestones, a.store.Now().In(taipei).Format(time.DateOnly))
	response.DesignFees = store.WithDeletedPayments(triggers.AttachTo(all.DesignFees), deleted)
	response.Advances = store.WithDeletedPayments(all.Advances, deleted)
	writeJSON(w, http.StatusOK, response)
}

func (a *api) setPaymentOutlook(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PaymentOutlookInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SetPaymentOutlook(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	a.listPayments(w, r)
}

func (a *api) billAdvances(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.AdvanceBillInput
	if !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.BillAdvances(r.Context(), id, input)
	respond(w, http.StatusCreated, milestone, err)
}

func (a *api) addDesignFee(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.MilestoneInput
	if !decodeJSON(w, r, &input) {
		return
	}
	fee, err := a.store.AddDesignFee(r.Context(), id, input, sentKey(r))
	respond(w, http.StatusCreated, fee, err)
}

func (a *api) deleteMilestone(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteMilestone(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) replacePayments(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request paymentsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	milestones, err := a.store.ReplacePayments(r.Context(), id, request.Milestones)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	all := store.CaseMilestones{Payments: milestones}
	if all.DesignFees, err = a.store.ListDesignFees(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	if all.Advances, err = a.store.ListAdvances(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	a.respondPayments(w, r, id, func(context.Context, int64) (store.CaseMilestones, error) { return all, nil })
}

func (a *api) requestPayment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PaymentDueInput
	if r.ContentLength != 0 && !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.RequestPayment(r.Context(), id, input)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) setPaymentDue(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PaymentDueInput
	if !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.SetPaymentDue(r.Context(), id, input)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) withdrawPaymentRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	milestone, err := a.store.WithdrawPaymentRequest(r.Context(), id)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) recordPaymentReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	milestone, err := a.store.RecordPaymentReminder(r.Context(), id)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) setRetention(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.RetentionInput
	if !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.SetRetention(r.Context(), id, input.RetentionMonths)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) setMilestoneTrigger(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.MilestoneTriggerInput
	if !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.SetMilestoneTrigger(r.Context(), id, input)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) markPaid(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request store.PaymentInput
	if !decodeJSON(w, r, &request) {
		return
	}
	milestone, err := a.store.MarkPaid(r.Context(), id, request, sentKey(r))
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) waiveShortfall(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	milestone, err := a.store.WaiveShortfall(r.Context(), id)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) receiptLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	milestone, err := a.store.ReceiptLink(r.Context(), id)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) setReceiptNo(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request receiptNoRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	milestone, err := a.store.SetReceiptNo(r.Context(), id, request.ReceiptNo)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) updatePaymentRecord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PaymentRecordUpdateInput
	if !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.UpdatePaymentRecord(r.Context(), id, input)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) deletePaymentRecord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PaymentRecordDeleteInput
	if !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.DeletePaymentRecord(r.Context(), id, input)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) listSiteLogs(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	logs, err := a.store.ListSiteLogs(r.Context(), id)
	respond(w, http.StatusOK, logs, err)
}

func (a *api) listStopDays(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	days, err := a.store.ListStopDays(r.Context(), id)
	respond(w, http.StatusOK, days, err)
}

func (a *api) createSiteLog(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SiteLogInput
	if !decodeJSON(w, r, &input) {
		return
	}
	log, err := a.store.CreateSiteLog(r.Context(), id, input)
	respond(w, http.StatusCreated, log, err)
}

func (a *api) updateSiteLog(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SiteLogInput
	if !decodeJSON(w, r, &input) {
		return
	}
	log, err := a.store.UpdateSiteLog(r.Context(), id, input)
	respond(w, http.StatusOK, log, err)
}

func (a *api) deleteSiteLog(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteSiteLog(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) uploadPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	photo, err := a.store.SavePhoto(r.Context(), id, header.Header.Get("Content-Type"), file)
	respond(w, http.StatusCreated, photo, err)
}

func (a *api) getPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.GetPhoto(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.servePhoto(w, r, photo)
}

var photoSizes = map[string]store.PhotoSize{"thumb": store.ThumbSize, "screen": store.ScreenSize}

func (a *api) servePhoto(w http.ResponseWriter, r *http.Request, photo store.Photo) {
	photoSize, sized := photoSizes[r.URL.Query().Get("size")]
	if photoUnchanged(w, r, photo.Version(photoSize)) {
		return
	}
	if sized {
		reader, size, err := a.store.OpenPhotoSized(r.Context(), photo, photoSize)
		if err == nil {
			writePhoto(w, r, reader, size, store.ThumbContentType, photoFileName(photo.ID, store.ThumbContentType))
			return
		}
		if !errors.Is(err, store.ErrNoThumbnail) {
			writeStoreError(w, err)
			return
		}
	}
	reader, size, err := a.store.OpenPhoto(r.Context(), photo)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writePhoto(w, r, reader, size, photo.ContentType, photoFileName(photo.ID, photo.ContentType))
}

func photoFileName(id int64, contentType string) string {
	return fmt.Sprintf("photo-%d%s", id, store.PhotoExtension(contentType))
}

func (a *api) progressLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if _, err := a.store.GetCase(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	token, err := a.store.EnsureShareLink(r.Context(), id, store.ShareProgress, id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) revokeShareLink(w http.ResponseWriter, r *http.Request) {
	if err := a.store.RevokeShareLink(r.Context(), r.PathValue("token")); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) recordShareLinkSent(w http.ResponseWriter, r *http.Request) {
	if err := a.store.RecordShareLinkSent(r.Context(), r.PathValue("token")); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) takeBackShareLinkSent(w http.ResponseWriter, r *http.Request) {
	if err := a.store.TakeBackShareLinkSent(r.Context(), r.PathValue("token")); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) listActivity(w http.ResponseWriter, r *http.Request) {
	activities, err := a.store.ListRecentActivity(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	entries, err := a.withActivityNextTrades(r.Context(), activities)
	respond(w, http.StatusOK, entries, err)
}

func (a *api) listArchivedReplies(w http.ResponseWriter, r *http.Request) {
	replies, err := a.store.ListArchivedReplies(r.Context())
	respond(w, http.StatusOK, replies, err)
}

type activityEntry struct {
	store.Activity
	NextTrade *nextTradeNotice `json:"nextTrade"`
}

func (a *api) withActivityNextTrades(ctx context.Context, activities []store.Activity) ([]activityEntry, error) {
	doneIn := []int64{}
	entries := make([]activityEntry, len(activities))
	for i, activity := range activities {
		entries[i] = activityEntry{Activity: activity}
		if activity.Kind == store.ActivityCrewDone {
			doneIn = append(doneIn, activity.CaseID)
		}
	}
	schedule, err := a.store.AssignmentsOfCases(ctx, doneIn)
	if err != nil {
		return nil, err
	}
	for i, activity := range activities {
		if activity.Kind != store.ActivityCrewDone {
			continue
		}
		for _, assignment := range schedule {
			if assignment.ID == activity.SourceID {
				entries[i].NextTrade = nextTrade(assignment, schedule)
			}
		}
	}
	return entries, nil
}

func (a *api) receivablesOverview(w http.ResponseWriter, r *http.Request) {
	overview, err := a.store.ReceivablesOverview(r.Context())
	respond(w, http.StatusOK, overview, err)
}

func (a *api) getStudio(w http.ResponseWriter, r *http.Request) {
	studio, err := a.store.GetStudio(r.Context())
	respond(w, http.StatusOK, studio, err)
}

func (a *api) saveStudio(w http.ResponseWriter, r *http.Request) {
	var input store.Studio
	if !decodeJSON(w, r, &input) {
		return
	}
	studio, err := a.store.SaveStudio(r.Context(), input)
	respond(w, http.StatusOK, studio, err)
}

func (a *api) updateStudio(w http.ResponseWriter, r *http.Request) {
	var patch store.StudioPatch
	if !decodeJSON(w, r, &patch) {
		return
	}
	studio, err := a.store.UpdateStudio(r.Context(), patch)
	respond(w, http.StatusOK, studio, err)
}

func (a *api) listFinishChanges(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if _, err := a.store.GetCase(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	changes, err := a.store.ListFinishChanges(r.Context(), id)
	respond(w, http.StatusOK, changes, err)
}
