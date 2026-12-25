package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) setRetention(id int64, months int, status int) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/retention", id), store.RetentionInput{RetentionMonths: months}, status, &milestone)
	return milestone
}

func (tc *testClient) sayWorkIsDone(caseID int64) {
	tc.t.Helper()
	var link store.AcceptanceLink
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	now := *tc.clock
	if !link.CanClose {
		*tc.clock = now.AddDate(1, 0, 0)
		tc.login()
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/construction-finished", caseID), store.ConstructionFinishedInput{Finished: true}, http.StatusOK, nil)
	*tc.clock = now
}

func (tc *testClient) acceptCase(caseID int64) {
	tc.t.Helper()
	tc.sayWorkIsDone(caseID)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
}

func (tc *testClient) caseSummary(caseID int64) store.CaseSummary {
	tc.t.Helper()
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	for _, c := range cases {
		if c.ID == caseID {
			return c.Summary
		}
	}
	tc.t.Fatalf("case %d not listed", caseID)
	return store.CaseSummary{}
}

func TestRetentionMilestoneBecomesDueMonthsAfterAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 950000, 50000)

	held := tc.setRetention(ms[1].ID, 12, http.StatusOK)
	if held.RetentionMonths != 12 || held.RetentionDueOn != "" || held.RetentionDue {
		t.Fatalf("retention before acceptance: %+v", held)
	}
	ms = tc.setMilestones(caseID, 950000, 50000)
	if ms[0].RetentionMonths != 0 || ms[1].RetentionMonths != 12 {
		t.Fatalf("retention after replacing the plan: %d/%d, want 0/12", ms[0].RetentionMonths, ms[1].RetentionMonths)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 950000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.acceptCase(caseID)
	payments := tc.milestones(caseID)
	if payments[1].RetentionDueOn != "2027-12-01" || payments[1].RetentionDue {
		t.Fatalf("retention after acceptance: %+v", payments[1])
	}
	if summary := tc.caseSummary(caseID); summary.RetentionDue != 0 || summary.ContractTotal != 1000000 {
		t.Fatalf("summary before due: %+v", summary)
	}

	*tc.clock = time.Date(2027, 11, 30, 15, 59, 0, 0, time.UTC)
	tc.login()
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if len(overview.RetentionDue) != 0 {
		t.Fatalf("retention due a minute early: %+v", overview.RetentionDue)
	}

	*tc.clock = time.Date(2027, 11, 30, 16, 0, 0, 0, time.UTC)
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	want := store.RetentionReceivable{MilestoneID: ms[1].ID, CaseID: caseID, CaseName: "追加減測試", Name: "工程款（第 2 期）", Amount: 50000, RetentionMonths: 12, DueOn: "2027-12-01"}
	if len(overview.RetentionDue) != 1 || overview.RetentionDue[0] != want {
		t.Fatalf("retention due = %+v, want %+v", overview.RetentionDue, want)
	}
	if overview.Unbilled != 50000 || overview.Outstanding != 0 {
		t.Errorf("unbilled/outstanding = %d/%d, want 50000/0", overview.Unbilled, overview.Outstanding)
	}
	if summary := tc.caseSummary(caseID); summary.RetentionDue != 1 || summary.ContractTotal != 1000000 {
		t.Fatalf("summary when due: %+v", summary)
	}
	if payments := tc.milestones(caseID); !payments[1].RetentionDue {
		t.Fatalf("milestone not flagged due: %+v", payments[1])
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), nil, http.StatusOK, nil)
	if summary := tc.caseSummary(caseID); summary.RetentionDue != 0 {
		t.Fatalf("requested retention still flagged: %+v", summary)
	}
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if len(overview.RetentionDue) != 0 || len(overview.Receivables) != 1 {
		t.Fatalf("after request: retention %+v receivables %+v", overview.RetentionDue, overview.Receivables)
	}
	tc.setRetention(ms[1].ID, 6, http.StatusConflict)
}

func TestRetentionValidation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 100000)
	path := fmt.Sprintf("/api/payments/%d/retention", ms[0].ID)

	tc.setRetention(ms[0].ID, 25, http.StatusBadRequest)
	tc.setRetention(ms[0].ID, -1, http.StatusBadRequest)
	tc.do(http.MethodPut, path, map[string]any{"retentionMonths": 6, "amount": 1}, http.StatusBadRequest, nil)
	tc.setRetention(ms[0].ID, 24, http.StatusOK)
	if cleared := tc.setRetention(ms[0].ID, 0, http.StatusOK); cleared.RetentionMonths != 0 {
		t.Fatalf("retention not cleared: %+v", cleared)
	}
	tc.setRetention(999999, 6, http.StatusNotFound)

	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), store.MilestoneInput{Name: "設計費", Amount: 30000}, http.StatusCreated, &fee)
	tc.setRetention(fee.ID, 6, http.StatusBadRequest)

	tc.anonymous().do(http.MethodPut, path, store.RetentionInput{RetentionMonths: 6}, http.StatusUnauthorized, nil)
}
