package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) setTrigger(id int64, kind domain.BillingTriggerKind, trade string, status int) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/trigger", id), store.MilestoneTriggerInput{Kind: kind, Trade: trade}, status, &milestone)
	return milestone
}

func (tc *testClient) scheduleTrade(caseID int64, trade, startsOn string) int64 {
	tc.t.Helper()
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: trade, StartsOn: startsOn}, http.StatusCreated, &assignment)
	return assignment.ID
}

func (tc *testClient) reportCrewDone(assignmentID int64) {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignmentID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": "阿明", "photoIds": []int64{}}, http.StatusOK, nil)
}

func (tc *testClient) paymentsResponse(caseID int64) paymentsResponse {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	return payments
}

func TestMilestoneBecomesReadyWhenEveryAssignmentOfItsTradeIsDone(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 300000, 300000, 300000, 100000)
	firstCarpentry := tc.scheduleTrade(caseID, "木作", "2026-12-02")
	secondCarpentry := tc.scheduleTrade(caseID, "木作", "2026-12-08")
	tc.scheduleTrade(caseID, "水電", "2026-12-01")

	if trades := tc.paymentsResponse(caseID).TriggerTrades; strings.Join(trades, ",") != "水電,木作" {
		t.Fatalf("trigger trades = %v, want 水電,木作", trades)
	}
	set := tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeDone, " 木作 ", http.StatusOK)
	if set.Trigger == nil || set.Trigger.Kind != domain.BillingTriggerTradeDone || set.Trigger.Trade != "木作" || set.Trigger.Ready {
		t.Fatalf("trigger after set: %+v", set.Trigger)
	}
	ms = tc.setMilestones(caseID, 300000, 300000, 300000, 100000)
	payments := tc.milestones(caseID)
	if payments[0].Trigger != nil || payments[1].Trigger == nil || payments[1].Trigger.Trade != "木作" {
		t.Fatalf("trigger after replacing the plan: %+v / %+v", payments[0].Trigger, payments[1].Trigger)
	}

	*tc.clock = time.Date(2026, 12, 3, 2, 0, 0, 0, time.UTC)
	tc.reportCrewDone(firstCarpentry)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("ready with one carpentry crew still working: %+v", summary)
	}
	*tc.clock = time.Date(2026, 12, 9, 17, 0, 0, 0, time.UTC)
	tc.reportCrewDone(secondCarpentry)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 1 {
		t.Fatalf("billing ready = %d, want 1", summary.BillingReady)
	}
	ready := tc.milestones(caseID)[1].Trigger
	if ready == nil || !ready.Ready || ready.MetOn != "2026-12-10" {
		t.Fatalf("ready trigger: %+v", ready)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), nil, http.StatusOK, nil)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("requested milestone still ready: %+v", summary)
	}
	if after := tc.milestones(caseID)[1].Trigger; after == nil || after.Ready || after.MetOn != "2026-12-10" {
		t.Fatalf("trigger after request: %+v", after)
	}
	tc.setTrigger(ms[1].ID, domain.BillingTriggerNone, "", http.StatusConflict)
}

func TestAcceptanceTriggerAndRetentionStayApart(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 850000, 100000, 50000)

	tc.setTrigger(ms[1].ID, domain.BillingTriggerAccepted, "木作", http.StatusOK)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.setRetention(ms[2].ID, 12, http.StatusOK)
	payments := tc.milestones(caseID)
	if payments[1].Trigger == nil || payments[1].Trigger.Trade != "" || payments[2].Trigger != nil {
		t.Fatalf("triggers: %+v / %+v", payments[1].Trigger, payments[2].Trigger)
	}
	tc.setTrigger(ms[2].ID, domain.BillingTriggerAccepted, "", http.StatusBadRequest)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerNone, "", http.StatusOK)

	tc.acceptCase(caseID)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 1 || summary.RetentionDue != 0 {
		t.Fatalf("summary after acceptance: %+v", summary)
	}
	if ready := tc.milestones(caseID)[1].Trigger; !ready.Ready || ready.MetOn != "2026-12-01" {
		t.Fatalf("acceptance trigger: %+v", ready)
	}
	tc.setTrigger(ms[1].ID, domain.BillingTriggerNone, "", http.StatusOK)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("cleared trigger still ready: %+v", summary)
	}
}

func TestBillingTriggerNeverReachesShareLinks(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 50000, 50000)
	tc.setTrigger(ms[1].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.acceptCase(caseID)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 1 {
		t.Fatalf("billing ready = %d, want 1", summary.BillingReady)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	requested := tc.requestPayment(ms[0].ID)
	client := tc.anonymous()
	for _, token := range []string{progress.Token, requested.ShareToken} {
		_, body := client.fetch("/api/share/" + token)
		for _, hidden := range []string{"trigger", "billingReady"} {
			if strings.Contains(string(body), hidden) {
				t.Fatalf("share %s leaks %q: %s", token, hidden, body)
			}
		}
	}
}

func TestBillingTriggerValidation(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 100000)
	tc.scheduleTrade(caseID, "木作", "2026-12-02")
	path := fmt.Sprintf("/api/payments/%d/trigger", ms[0].ID)

	tc.setTrigger(ms[0].ID, "someday", "", http.StatusBadRequest)
	tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeDone, " ", http.StatusBadRequest)
	tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeDone, "油漆", http.StatusBadRequest)
	tc.do(http.MethodPut, path, map[string]any{"kind": "accepted", "amount": 1}, http.StatusBadRequest, nil)
	tc.setTrigger(999999, domain.BillingTriggerAccepted, "", http.StatusNotFound)

	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), store.MilestoneInput{Name: "設計費", Amount: 30000}, http.StatusCreated, &fee)
	tc.setTrigger(fee.ID, domain.BillingTriggerAccepted, "", http.StatusBadRequest)

	tc.anonymous().do(http.MethodPut, path, store.MilestoneTriggerInput{Kind: domain.BillingTriggerAccepted}, http.StatusUnauthorized, nil)
	if set := tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeDone, "木作", http.StatusOK); set.Trigger == nil || set.Trigger.Ready {
		t.Fatalf("trade trigger before any report: %+v", set.Trigger)
	}
}
