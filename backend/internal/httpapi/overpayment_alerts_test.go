package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseDetailSummary(caseID int64) store.CaseSummary {
	tc.t.Helper()
	var detail store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	return detail.Summary
}

func (tc *testClient) openOverpayments() store.OpenOverpayments {
	tc.t.Helper()
	var open store.OpenOverpayments
	tc.do(http.MethodGet, "/api/overpayments", nil, http.StatusOK, &open)
	return open
}

func (tc *testClient) archivedSummaries() map[int64]store.CaseSummary {
	tc.t.Helper()
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases?archived=true", nil, http.StatusOK, &cases)
	summaries := map[int64]store.CaseSummary{}
	for _, c := range cases {
		summaries[c.ID] = c.Summary
	}
	return summaries
}

func TestCaseSummaryShowsOverpaymentUntilRefundedEvenWhenArchived(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	settled := tc.caseWithConfirmedQuote(50000)

	if summary := tc.caseDetailSummary(caseID); summary.OverpaymentDue != 10000 || summary.RefundedTotal != 0 || summary.PaidTotal != 100000 {
		t.Fatalf("before refund: %+v", summary)
	}
	if summary := tc.listedCases()[settled]; summary.OverpaymentDue != 0 || summary.RefundedTotal != 0 {
		t.Fatalf("case without overpayment: %+v", summary)
	}
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 6000, Method: store.PaymentMethodTransfer}, http.StatusCreated)
	if summary := tc.listedCases()[caseID]; summary.OverpaymentDue != 4000 || summary.RefundedTotal != 6000 || summary.PaidTotal != 100000 {
		t.Fatalf("after partial refund: %+v", summary)
	}
	open := tc.openOverpayments()
	if open.Total != 4000 || len(open.Items) != 1 || open.Items[0].CaseID != caseID || open.Items[0].Archived {
		t.Fatalf("open overpayments = %+v", open)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if summary := tc.archivedSummaries()[caseID]; summary.OverpaymentDue != 4000 || summary.RefundedTotal != 6000 {
		t.Fatalf("archived list lost the overpayment: %+v", summary)
	}
	if open := tc.openOverpayments(); open.Total != 4000 || len(open.Items) != 1 || !open.Items[0].Archived {
		t.Fatalf("archived case missing from open overpayments: %+v", open)
	}

	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 4000, Method: store.PaymentMethodCash}, http.StatusCreated)
	if summary := tc.caseDetailSummary(caseID); summary.OverpaymentDue != 0 || summary.RefundedTotal != 10000 {
		t.Fatalf("after full refund: %+v", summary)
	}
	if open := tc.openOverpayments(); open.Total != 0 || len(open.Items) != 0 {
		t.Fatalf("fully refunded case still open: %+v", open)
	}
	tc.anonymous().do(http.MethodGet, "/api/overpayments", nil, http.StatusUnauthorized, nil)
}

func TestOverpaymentQueriesDoNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	paths := []string{"/api/cases", "/api/cases?archived=true", "/api/overpayments"}
	queriesOf := func() map[string]int64 {
		counts := map[string]int64{}
		for _, path := range paths {
			tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "觸發快取更新"}, http.StatusCreated, nil)
			before := counter.count.Load()
			tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
			counts[path] = counter.count.Load() - before
		}
		return counts
	}
	archived := tc.overpaidCase()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)
	tc.overpaidCase()
	few := queriesOf()
	for range 3 {
		other := tc.overpaidCase()
		tc.recordRefund(other, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 1000, Method: store.PaymentMethodCash}, http.StatusCreated)
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", tc.overpaidCase()), nil, http.StatusOK, nil)
	}
	many := queriesOf()
	for _, path := range paths {
		if many[path] != few[path] {
			t.Errorf("GET %s ran %d queries with 2 overpaid cases and %d with 8", path, few[path], many[path])
		}
	}
}
