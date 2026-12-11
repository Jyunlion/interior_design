package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestReceiptLinkForMilestonePaidWithoutRequest(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "clientName": "王小姐"}, http.StatusCreated, &home)
	milestones := tc.setMilestones(home.ID, 300000, 200000)
	first, second := milestones[0].ID, milestones[1].ID

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/receipt-link", second), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/payments/999999/receipt-link", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/payments/%d/receipt-link", first), nil, http.StatusUnauthorized, nil)

	var paid store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", first), markPaidRequest{PaidAmount: 300000, PaidOn: "2026-12-01", ReceiptNo: "AB-12345678"}, http.StatusOK, &paid)
	if paid.ShareToken != "" {
		t.Fatalf("marking paid without a request should not create a link, got %q", paid.ShareToken)
	}

	var linked store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/receipt-link", first), nil, http.StatusOK, &linked)
	if linked.ShareToken == "" || linked.Status != domain.PaymentPaid || linked.PaidAmount != 300000 {
		t.Fatalf("receipt link = %+v", linked)
	}
	var again store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/receipt-link", first), nil, http.StatusOK, &again)
	if again.ShareToken != linked.ShareToken {
		t.Fatalf("second call made a new token %q, want %q", again.ShareToken, linked.ShareToken)
	}

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+linked.ShareToken, nil, http.StatusOK, &view)
	if view.Kind != store.SharePayment || view.Payment == nil || view.Payment.ID != first || view.Payment.ReceiptNo != "AB-12345678" || view.Payment.Status != domain.PaymentPaid {
		t.Fatalf("share view = %+v", view)
	}
	if listed := tc.milestones(home.ID); listed[0].ShareToken != linked.ShareToken || listed[1].RequestedAt != nil {
		t.Fatalf("milestones after receipt link = %+v", listed)
	}
}
