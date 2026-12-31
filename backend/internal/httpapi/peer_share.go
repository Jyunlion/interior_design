package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type peerView struct {
	Case store.CaseWithSummary `json:"case"`
	store.CaseRecords
	FinishedMargin *finishedMargin `json:"finishedMargin,omitempty"`
}

type finishedMargin struct {
	Cost            int64 `json:"cost"`
	CostsIncomplete bool  `json:"costsIncomplete"`
}

func (a *api) registerPeerShare(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/peer-link":        a.getPeerLink,
		"POST /api/cases/{id}/peer-link":       a.createPeerLink,
		"POST /api/cases/{id}/peer-link/renew": a.renewPeerLink,
		"DELETE /api/cases/{id}/peer-link":     a.revokePeerLink,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) peerCaseID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return 0, false
	}
	if _, err := a.store.GetCase(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return 0, false
	}
	return id, true
}

func (a *api) getPeerLink(w http.ResponseWriter, r *http.Request) {
	id, ok := a.peerCaseID(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, shareLinkResponse{Token: a.store.PeerShareToken(r.Context(), id)})
}

func (a *api) createPeerLink(w http.ResponseWriter, r *http.Request) {
	id, ok := a.peerCaseID(w, r)
	if !ok {
		return
	}
	token, err := a.store.EnsureShareLink(r.Context(), id, store.SharePeer, id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) renewPeerLink(w http.ResponseWriter, r *http.Request) {
	id, ok := a.peerCaseID(w, r)
	if !ok {
		return
	}
	token, err := a.store.RenewPeerShareLink(r.Context(), id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) revokePeerLink(w http.ResponseWriter, r *http.Request) {
	id, ok := a.peerCaseID(w, r)
	if !ok {
		return
	}
	respond(w, http.StatusOK, shareLinkResponse{}, a.store.RevokePeerShareLink(r.Context(), id))
}

func (a *api) buildPeerView(ctx context.Context, caseID int64) (json.RawMessage, error) {
	export, err := a.buildCaseExport(ctx, caseID)
	if err != nil {
		return nil, err
	}
	profit, err := a.store.CaseProfit(ctx, caseID)
	if err != nil {
		return nil, err
	}
	records := export.CaseRecords
	records.SiteLogs = slices.DeleteFunc(records.SiteLogs, func(log store.SiteLog) bool { return log.OnlyMe })
	records.Signatures = []store.Signature{}
	records.Deposits = []store.Deposit{}
	records.Proposals = []store.Proposal{}
	records.DesignAgreements = []store.DesignAgreement{}
	records.ConstructionContracts = []store.ConstructionContract{}
	records.DesignSteps = []store.DesignStep{}
	records.Estimates = []store.Estimate{}
	records.Needs = []store.Need{}
	records.NeedConfirmations = []store.NeedConfirmation{}
	records.NeedLandings = []store.NeedLanding{}
	records.Outlets = []store.Outlet{}
	records.OutletConfirmations = []store.OutletConfirmation{}
	records.Cabinets = []store.Cabinet{}
	records.CabinetConfirmations = []store.CabinetConfirmation{}
	records.Lights = []store.Light{}
	records.Doors = []store.Door{}
	records.Aircons = []store.Aircon{}
	records.LightConfirmations = []store.LightConfirmation{}
	records.DoorConfirmations = []store.DoorConfirmation{}
	records.AirconConfirmations = []store.AirconConfirmation{}
	records.Surfaces = []store.SurfaceFinish{}
	records.ListAsks = []store.CaseListAsk{}
	records.CrewPrices = []store.CrewPriceRequest{}
	records.VisitAsks = []store.CaseVisitAsk{}
	for i := range records.Schedule {
		records.Schedule[i].WorkOrders, records.Schedule[i].WorkOrderExtras = nil, nil
		records.Schedule[i].PhoneAgreements, records.Schedule[i].TakeOver, records.Schedule[i].Leaves = nil, nil, nil
		for day := range records.Schedule[i].LaborDays {
			records.Schedule[i].LaborDays[day].Leave = nil
		}
	}
	for i := range records.CrewIssues {
		records.CrewIssues[i].Fix, records.CrewIssues[i].Fixers = nil, nil
	}
	records.PhotoSpots = []store.PhotoSpot{}
	records.PhotoDimensions = []store.PhotoDimensions{}
	for i := range records.Quotes {
		records.Quotes[i].LeftOut = nil
		withoutOneClientPrices(records.Quotes[i].Items)
	}
	for i := range records.ChangeOrders {
		withoutOneClientPrices(records.ChangeOrders[i].Items)
	}
	for i := range records.Selections {
		records.Selections[i].Seen = nil
	}
	for i := range records.ClientItems {
		records.ClientItems[i].Budget = 0
	}
	records.SelectionTakeBacks = []store.SelectionTakeBack{}
	records.FamilyOpinions = []store.FamilyOpinion{}
	records.MeetingAgenda = []store.AgendaEdit{}
	records.FirstMeetingAnswers = []store.FirstMeetingRecord{}
	records.Belongings = nil
	records.WeeklyReports = []store.WeeklyReport{}
	for i := range records.CrewClaims {
		records.CrewClaims[i].AdjustReason = ""
		records.CrewClaims[i].Pay.PhoneAgreements = nil
	}
	for i := range records.DesignFees {
		records.DesignFees[i].AgreementID = 0
	}
	withoutLateness(records.Payments)
	withoutLateness(records.DesignFees)
	withoutTransferReports(records.Payments)
	withoutTransferReports(records.DesignFees)
	export.Case.Summary = peerSummary(export.Case.Summary)
	export.Case.InvoiceInfo = nil
	export.Case.Budget = 0
	raw, err := json.Marshal(peerView{Case: export.Case, CaseRecords: records, FinishedMargin: finishedMarginOf(profit)})
	if err != nil {
		return nil, err
	}
	var decoded any
	if err := json.Unmarshal(raw, &decoded); err != nil {
		return nil, err
	}
	return json.Marshal(withoutPrivateKeys(decoded))
}

func finishedMarginOf(profit *store.CaseProfitReport) *finishedMargin {
	if profit == nil || !profit.Completed {
		return nil
	}
	return &finishedMargin{Cost: profit.FinishedCost, CostsIncomplete: profit.CostsIncomplete()}
}

func withoutOneClientPrices(items []store.LineItemView) {
	for i := range items {
		items[i].UsualPrice, items[i].UsualCost = 0, 0
	}
}

func withoutLateness(milestones []store.PaymentMilestone) {
	for i, milestone := range milestones {
		if milestone.Status != domain.PaymentOverdue {
			continue
		}
		milestones[i].Status = domain.PaymentRequested
		if milestone.PaidAmount > 0 {
			milestones[i].Status = domain.PaymentPartial
		}
	}
}

func withoutTransferReports(milestones []store.PaymentMilestone) {
	for i := range milestones {
		milestones[i].TransferReports = []store.TransferReport{}
		milestones[i].DismissedReport = nil
	}
}

func peerSummary(summary store.CaseSummary) store.CaseSummary {
	summary.OverduePaymentsCount = 0
	summary.PaymentOverdueCount = 0
	summary.PaymentOverdueDays = 0
	summary.OverdueTransferReported = 0
	summary.PendingTransferReports = 0
	summary.DepositsOutstanding = 0
	summary.OverdueDeposits = 0
	summary.NeedsToReview = 0
	summary.OutletsToReview = 0
	summary.OutletRemindsDue = 0
	summary.CabinetsToReview = 0
	summary.ListsAsked = nil
	summary.ProposalsAsked = nil
	summary.CabinetRemindsDue = 0
	summary.LightsToReview = 0
	summary.DoorsToReview = 0
	summary.AirconsToReview = 0
	summary.LightRemindsDue = 0
	summary.DoorRemindsDue = 0
	summary.AirconRemindsDue = 0
	summary.SizesToReview = 0
	summary.CrewPricesBack = 0
	summary.CrewPricesOpenIn = 0
	summary.WorkOrdersQuestioned = nil
	summary.CrewPayUnset = nil
	summary.CrewReschedules = nil
	summary.StandInAnswers = nil
	summary.CrewDatesUntold = nil
	summary.AddedAfterDone = nil
	summary.DesignStepsDue = nil
	summary.WeeklyReport = nil
	summary.NoticeOutdated = false
	summary.WaitingSince = nil
	summary.FirstReportedMilestoneID = 0
	summary.DepositsMissingRefundDate = 0
	summary.CrewFixes = nil
	summary.CrewReadiness = nil
	summary.KeysToCollect = nil
	return summary
}

func withoutPrivateKeys(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		for key, nested := range typed {
			if strings.HasSuffix(strings.ToLower(key), "token") || key == "accountLast5" {
				delete(typed, key)
				continue
			}
			typed[key] = withoutPrivateKeys(nested)
		}
	case []any:
		for index, nested := range typed {
			typed[index] = withoutPrivateKeys(nested)
		}
	}
	return value
}

func (a *api) peerLink(r *http.Request) bool {
	link, err := a.store.ResolveShareLink(r.Context(), r.PathValue("token"))
	return err == nil && link.Kind == store.SharePeer
}
