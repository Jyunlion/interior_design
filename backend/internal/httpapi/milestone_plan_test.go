package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) paymentsOf(caseID int64) paymentsResponse {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	return payments
}

func (tc *testClient) setQuoteTotal(quoteID, total int64) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quoteID), map[string]any{"items": []map[string]any{item("木作", "系統櫃", "式", 1000, total)}}, http.StatusOK, nil)
}

func TestSplitBaseUsesLatestQuoteBeforeConfirmation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("簽約前分期")
	if got := tc.paymentsOf(caseID).SplitBase; got != (store.MilestoneSplitBase{}) {
		t.Fatalf("no quote split base = %+v", got)
	}
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 363000))
	payments := tc.paymentsOf(caseID)
	if payments.SplitBase != (store.MilestoneSplitBase{Total: 363000, Basis: store.SplitBasisQuote}) {
		t.Fatalf("draft split base = %+v", payments.SplitBase)
	}
	var suggested int64
	for _, input := range payments.Suggested {
		suggested += input.Amount
	}
	if suggested != 363000 {
		t.Fatalf("suggested total = %d", suggested)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.approvedChangeOrder(caseID, "吊櫃", 1000, 52000)
	if got := tc.paymentsOf(caseID).SplitBase; got != (store.MilestoneSplitBase{Total: 415000, Basis: store.SplitBasisContract}) {
		t.Fatalf("confirmed split base = %+v", got)
	}
}

func TestPlannedMilestonesFollowQuoteTotalUntilBilled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("報價改價")
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 363000))
	tc.setMilestones(caseID, 108900, 145200, 108900)

	tc.setQuoteTotal(quote.ID, 400000)
	if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != "[120000 160000 120000]" {
		t.Fatalf("after raise = %s", got)
	}
	tc.setQuoteTotal(quote.ID, 333333)
	if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != "[100000 133333 100000]" {
		t.Fatalf("after odd total = %s", got)
	}

	tc.setMilestones(caseID, 100000)
	tc.setQuoteTotal(quote.ID, 666666)
	if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != "[200000]" {
		t.Fatalf("amount-based milestone should scale by the same ratio, got %s", got)
	}

	milestones := tc.milestones(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 50000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.setQuoteTotal(quote.ID, 1000000)
	if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != "[200000]" {
		t.Fatalf("billed milestones must stay fixed, got %s", got)
	}
}

func TestConfirmedQuoteEditsDoNotRescaleMilestones(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.setMilestones(caseID, 30000, 40000, 30000)
	var next store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), map[string]any{}, http.StatusCreated, &next)
	tc.setQuoteTotal(next.ID, 200000)
	if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != "[30000 40000 30000]" {
		t.Fatalf("a new draft after confirmation must not touch milestones, got %s", got)
	}
}

func billingText(billing *store.ChangeOrderBilling) string {
	if billing == nil {
		return "<nil>"
	}
	return fmt.Sprintf("merged=%t new=%t %v", billing.Merged, billing.NewPeriod, billing.Periods)
}

func (tc *testClient) draftChangeOrder(caseID int64, title string, quantityMilli, unitPrice int64) store.ChangeOrder {
	tc.t.Helper()
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": title, "items": []map[string]any{item("木作", title, "式", quantityMilli, unitPrice)},
	}, http.StatusCreated, &order)
	return order
}

func TestChangeOrderShowsWhichPeriodItLandsIn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	none := tc.draftChangeOrder(caseID, "沒有分期", 1000, 1000)
	if got := billingText(none.Billing); got != "<nil>" {
		t.Fatalf("no milestones billing = %s", got)
	}
	milestones := tc.setMilestones(caseID, 30000, 40000, 30000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)

	addition := tc.draftChangeOrder(caseID, "吊櫃", 1000, 12000)
	if got := billingText(addition.Billing); got != "merged=false new=false [{2 第 2 期}]" {
		t.Fatalf("draft addition billing = %s", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", addition.ID), nil, http.StatusOK, &addition)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+addition.ShareToken, nil, http.StatusOK, &view)
	if got := billingText(view.ChangeOrder.Billing); got != "merged=false new=false [{2 第 2 期}]" {
		t.Fatalf("shared addition billing = %s", got)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+addition.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, &view)
	if got := billingText(view.ChangeOrder.Billing); got != "merged=true new=false [{2 第 2 期}]" {
		t.Fatalf("approved addition billing = %s", got)
	}

	deduction := tc.draftChangeOrder(caseID, "取消天花板", -1000, 45000)
	if got := billingText(deduction.Billing); got != "merged=false new=false [{3 第 3 期} {2 第 2 期}]" {
		t.Fatalf("deduction billing = %s", got)
	}

	for _, milestone := range tc.milestones(caseID)[1:] {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestone.ID), nil, http.StatusOK, nil)
	}
	late := tc.draftChangeOrder(caseID, "加插座", 1000, 3000)
	if got := billingText(late.Billing); got != "merged=false new=true [{4 追加 #4 加插座}]" {
		t.Fatalf("all billed addition = %s", got)
	}
}
