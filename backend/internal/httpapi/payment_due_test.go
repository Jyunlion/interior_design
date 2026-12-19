package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestPaymentLinkShowsDueDateUntilPaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "付款期限"}, http.StatusCreated, &c)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", c.ID), map[string]any{"name": "丈量費", "amount": 3000}, http.StatusCreated, &fee)
	if fee.DueOn != "" {
		t.Fatalf("pending fee has due date: %+v", fee)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fee.ID), nil, http.StatusOK, &fee)
	if fee.DueOn != "2026-12-08" {
		t.Fatalf("designer due on = %q", fee.DueOn)
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+fee.ShareToken, nil, http.StatusOK, &view)
	if view.Payment == nil || view.Payment.DueOn != "2026-12-08" {
		t.Fatalf("share payment: %+v", view.Payment)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", fee.ID), store.PaymentInput{PaidAmount: 3000, PaidOn: "2026-12-02"}, http.StatusOK, nil)
	var paidView shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+fee.ShareToken, nil, http.StatusOK, &paidView)
	if paidView.Payment.DueOn != "" {
		t.Fatalf("paid payment still has due date: %+v", paidView.Payment)
	}
}
