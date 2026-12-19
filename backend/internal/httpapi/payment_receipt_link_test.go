package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestReceiptLinkForMilestonePaidWithoutRequest(t *testing.T) {
	t.Parallel()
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
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", first), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-01", ReceiptNo: "AB-12345678"}, http.StatusOK, &paid)
	if paid.ShareToken == "" {
		t.Fatal("marking paid without a request should still create a receipt link")
	}

	var linked store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/receipt-link", first), nil, http.StatusOK, &linked)
	if linked.ShareToken != paid.ShareToken || linked.Status != domain.PaymentPaid || linked.PaidAmount != 300000 {
		t.Fatalf("receipt link = %+v, want the link made when paid (%q)", linked, paid.ShareToken)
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

func TestMarkPaidRecordsWhenPaymentWasEntered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "clientName": "林先生"}, http.StatusCreated, &home)
	tc.confirmedQuoteVersion(home.ID, item("木作", "系統櫃", "式", 1000, 300000))
	first := tc.setMilestones(home.ID, 300000)[0].ID

	var requested store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first), nil, http.StatusOK, &requested)
	if requested.PaidRecordedAt != nil {
		t.Fatalf("requested milestone paidRecordedAt = %v, want nil", requested.PaidRecordedAt)
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusOK, nil)

	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	recordedAt := *tc.clock
	var paid store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", first), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-02"}, http.StatusOK, &paid)
	if paid.PaidRecordedAt == nil || !paid.PaidRecordedAt.Equal(recordedAt) {
		t.Fatalf("paidRecordedAt = %v, want %v", paid.PaidRecordedAt, recordedAt)
	}
	if listed := tc.milestones(home.ID); listed[0].PaidRecordedAt == nil || !listed[0].PaidRecordedAt.Equal(recordedAt) {
		t.Fatalf("listed paidRecordedAt = %v, want %v", listed[0].PaidRecordedAt, recordedAt)
	}

	var opens []store.LinkOpen
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", home.ID), nil, http.StatusOK, &opens)
	if len(opens) != 1 || !opens[0].LastOpenedAt.Before(recordedAt) {
		t.Fatalf("opens before receipt = %+v", opens)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	tc.anonymous().do(http.MethodGet, "/api/share/"+paid.ShareToken, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", home.ID), nil, http.StatusOK, &opens)
	if len(opens) != 1 || !opens[0].LastOpenedAt.After(recordedAt) || opens[0].OpenCount != 2 {
		t.Fatalf("opens after receipt = %+v", opens)
	}
}
