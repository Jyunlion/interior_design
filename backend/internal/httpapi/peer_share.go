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
	withoutLateness(records.Payments, &export.Case.Summary)
	withoutLateness(records.DesignFees, &export.Case.Summary)
	export.Case.Summary.DepositsOutstanding = 0
	export.Case.InvoiceInfo = nil
	export.Case.Budget = 0
	export.Case.Summary.OverdueDeposits = 0
	export.Case.Summary.NeedsToReview = 0
	export.Case.Summary.OutletsToReview = 0
	export.Case.Summary.OutletRemindsDue = 0
	export.Case.Summary.CabinetsToReview = 0
	export.Case.Summary.ListsAsked = nil
	export.Case.Summary.ProposalsAsked = nil
	export.Case.Summary.CabinetRemindsDue = 0
	export.Case.Summary.LightsToReview = 0
	export.Case.Summary.DoorsToReview = 0
	export.Case.Summary.AirconsToReview = 0
	export.Case.Summary.LightRemindsDue = 0
	export.Case.Summary.DoorRemindsDue = 0
	export.Case.Summary.AirconRemindsDue = 0
	export.Case.Summary.SizesToReview = 0
	export.Case.Summary.CrewPricesBack = 0
	export.Case.Summary.CrewPricesOpenIn = 0
	export.Case.Summary.WorkOrdersQuestioned = nil
	export.Case.Summary.CrewPayUnset = nil
	export.Case.Summary.CrewReschedules = nil
	export.Case.Summary.StandInAnswers = nil
	export.Case.Summary.CrewDatesUntold = nil
	export.Case.Summary.AddedAfterDone = nil
	export.Case.Summary.DesignStepsDue = nil
	export.Case.Summary.WeeklyReport = nil
	export.Case.Summary.NoticeOutdated = false
	export.Case.Summary.WaitingSince = nil
	export.Case.Summary.FirstReportedMilestoneID = 0
	export.Case.Summary.DepositsMissingRefundDate = 0
	raw, err := json.Marshal(peerView{Case: export.Case, CaseRecords: records, FinishedMargin: finishedMarginOf(profit)})
	if err != nil {
		return nil, err
	}
	var decoded any
	if err := json.Unmarshal(raw, &decoded); err != nil {
		return nil, err
	}
	return json.Marshal(withoutLinkTokens(decoded))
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

func withoutLateness(milestones []store.PaymentMilestone, summary *store.CaseSummary) {
	for i, milestone := range milestones {
		if milestone.Status != domain.PaymentOverdue {
			continue
		}
		milestones[i].Status = domain.PaymentRequested
		if milestone.PaidAmount > 0 {
			milestones[i].Status = domain.PaymentPartial
		}
	}
	summary.OverduePaymentsCount = 0
	summary.PaymentOverdueCount = 0
	summary.PaymentOverdueDays = 0
	summary.OverdueTransferReported = 0
}

func withoutLinkTokens(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		for key, nested := range typed {
			if strings.HasSuffix(strings.ToLower(key), "token") {
				delete(typed, key)
				continue
			}
			typed[key] = withoutLinkTokens(nested)
		}
	case []any:
		for index, nested := range typed {
			typed[index] = withoutLinkTokens(nested)
		}
	}
	return value
}

func (a *api) peerLink(r *http.Request) bool {
	link, err := a.store.ResolveShareLink(r.Context(), r.PathValue("token"))
	return err == nil && link.Kind == store.SharePeer
}
