package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func restPath(caseID int64) string {
	return fmt.Sprintf("/api/cases/%d/settlement/rest", caseID)
}

func (tc *testClient) readyToBill(caseID int64) []store.PaymentMilestone {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	var ready []store.PaymentMilestone
	for _, milestone := range payments.Milestones {
		if milestone.RequestedAt == nil && milestone.Trigger != nil && milestone.Trigger.Ready {
			ready = append(ready, milestone)
		}
	}
	return ready
}

func TestSignedSettlementBillsWhatTheInstallmentsLeftOut(t *testing.T) {
	t.Parallel()
	for name, billed := range map[string]func(*testClient, []store.PaymentMilestone){
		"paid":   func(tc *testClient, ms []store.PaymentMilestone) { tc.recordPayment(ms[0].ID, 60000, "2026-12-01", "") },
		"billed": func(tc *testClient, ms []store.PaymentMilestone) { tc.requestPayment(ms[0].ID) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
			caseID := tc.caseWithConfirmedQuote(100000)
			billed(tc, tc.setMilestones(caseID, 60000, 25000))
			tc.do(http.MethodPost, restPath(caseID), nil, http.StatusConflict, nil)
			tc.signedSettlementOf(caseID)

			tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), map[string]any{"milestones": []map[string]any{{"name": "尾款", "amount": 40000}}}, http.StatusConflict, nil)
			if got := tc.settlementOverview(caseID).Uncovered; got != 15000 {
				t.Fatalf("uncovered = %d", got)
			}
			var rest store.PaymentMilestone
			tc.do(http.MethodPost, restPath(caseID), nil, http.StatusCreated, &rest)
			if rest.Name != "尾款" || rest.Amount != 15000 {
				t.Fatalf("rest = %+v", rest)
			}
			tc.do(http.MethodPost, restPath(caseID), nil, http.StatusConflict, nil)
			overview := tc.settlementOverview(caseID)
			if overview.Uncovered != 0 || overview.Latest.Changed {
				t.Fatalf("after adding the rest: uncovered %d, changed %v", overview.Uncovered, overview.Latest.Changed)
			}
			ready := tc.readyToBill(caseID)
			if len(ready) != 2 || ready[1].ID != rest.ID {
				t.Fatalf("ready to bill = %+v", ready)
			}
			tc.requestPayment(rest.ID)
		})
	}
}

func TestInstallmentsThatCoverTheSettlementLeaveNothingToAdd(t *testing.T) {
	t.Parallel()
	signed := newSignedSettlement(t)
	if got := signed.tc.settlementOverview(signed.caseID).Uncovered; got != 0 {
		t.Fatalf("uncovered = %d", got)
	}
	signed.tc.recordPayment(signed.milestones[1].ID, 100000, "2026-12-08", "")
	if got := signed.tc.settlementOverview(signed.caseID).Uncovered; got != 0 {
		t.Fatalf("uncovered after a partial payment = %d", got)
	}
}

func TestAReportedTransferIsConfirmedBeforeTheSettlementIsIssued(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(100000)
	bill := tc.requestPayment(tc.setMilestones(caseID, 60000, 40000)[0].ID)
	tc.anonymous().do(http.MethodPost, transferPath(bill), transferInput(60000, "2026-12-09", ""), http.StatusCreated, nil)
	path := fmt.Sprintf("/api/cases/%d/settlement", caseID)

	tc.do(http.MethodPost, path, nil, http.StatusConflict, nil)
	if tc.settlementOverview(caseID).Latest != nil {
		t.Fatal("a refused settlement was issued")
	}
	var chosen store.SettlementRecord
	tc.do(http.MethodPost, path+"?leaveOutReported=true", nil, http.StatusOK, &chosen)
	if chosen.Settlement.DueNow != 100000 {
		t.Fatalf("due = %d", chosen.Settlement.DueNow)
	}
	tc.recordPayment(bill.ID, 60000, "2026-12-09", "")
	var after store.SettlementRecord
	tc.do(http.MethodPost, path, nil, http.StatusOK, &after)
	if after.Settlement.DueNow != 40000 || after.Settlement.PaidTotal != 60000 {
		t.Fatalf("after confirming = %+v", after.Settlement)
	}
}
