package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) billingPreview(caseID int64, query url.Values) string {
	tc.t.Helper()
	var preview store.ChangeOrderBillingPreview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-order-billing-preview?%s", caseID, query.Encode()), nil, http.StatusOK, &preview)
	return billingText(preview.Billing)
}

func TestChangeOrderBillingPreviewFollowsDraftAmount(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	if got := tc.billingPreview(caseID, url.Values{"amount": {"5000"}}); got != "<nil>" {
		t.Fatalf("no milestones preview = %s", got)
	}
	milestones := tc.setMilestones(caseID, 30000, 40000, 30000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)

	cases := []struct {
		amount string
		want   string
	}{
		{"0", "<nil>"},
		{"12000", "merged=false new=false [{2 第 2 期}]"},
		{"-20000", "merged=false new=false [{3 第 3 期}]"},
		{"-45000", "merged=false new=false [{3 第 3 期} {2 第 2 期}]"},
	}
	for _, c := range cases {
		if got := tc.billingPreview(caseID, url.Values{"amount": {c.amount}}); got != c.want {
			t.Fatalf("amount %s preview = %s, want %s", c.amount, got, c.want)
		}
	}

	draft := tc.draftChangeOrder(caseID, "吊櫃", 1000, 12000)
	preview := tc.billingPreview(caseID, url.Values{"amount": {"12000"}, "changeOrderId": {fmt.Sprint(draft.ID)}, "title": {"吊櫃"}})
	if preview != billingText(draft.Billing) {
		t.Fatalf("preview %s differs from saved draft billing %s", preview, billingText(draft.Billing))
	}

	for _, milestone := range tc.milestones(caseID)[1:] {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestone.ID), nil, http.StatusOK, nil)
	}
	if got := tc.billingPreview(caseID, url.Values{"amount": {"3000"}, "title": {" 加插座 "}}); got != "merged=false new=true [{4 追加 #2 加插座}]" {
		t.Fatalf("new change order preview = %s", got)
	}
	if got := tc.billingPreview(caseID, url.Values{"amount": {"3000"}, "title": {"改吊櫃"}, "changeOrderId": {fmt.Sprint(draft.ID)}}); got != "merged=false new=true [{4 追加 #1 改吊櫃}]" {
		t.Fatalf("existing draft preview = %s", got)
	}
	if got := tc.billingPreview(caseID, url.Values{"amount": {"-3000"}}); got != "merged=false new=false []" {
		t.Fatalf("all billed deduction preview = %s", got)
	}
}

func TestChangeOrderBillingPreviewRejectsBadInput(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	other := tc.caseWithConfirmedQuote(50000)
	foreign := tc.draftChangeOrder(other, "別案", 1000, 1000)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-order-billing-preview?amount=abc", caseID), nil, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-order-billing-preview?amount=1&changeOrderId=x", caseID), nil, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-order-billing-preview?amount=1&changeOrderId=%d", caseID, foreign.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, "/api/cases/999999/change-order-billing-preview?amount=1", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-order-billing-preview?amount=1", caseID), nil, http.StatusUnauthorized, nil)
}
