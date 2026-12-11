package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestPaymentMethodIsRecordedPerPayment(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳宅", "clientName": "陳先生"}, http.StatusCreated, &home)
	milestone := tc.setMilestones(home.ID, 100000)[0]
	paidPath := fmt.Sprintf("/api/payments/%d/paid", milestone.ID)

	rejected := []store.PaymentInput{
		{PaidAmount: 10000, PaidOn: "2026-12-01", Method: "credit"},
		{PaidAmount: 10000, PaidOn: "2026-12-01", Method: store.PaymentMethodCash, AccountLast5: "12345"},
		{PaidAmount: 10000, PaidOn: "2026-12-01", Method: store.PaymentMethodTransfer, AccountLast5: "1234"},
		{PaidAmount: 10000, PaidOn: "2026-12-01", Method: store.PaymentMethodTransfer, AccountLast5: "12a45"},
	}
	for _, input := range rejected {
		tc.do(http.MethodPost, paidPath, input, http.StatusBadRequest, nil)
	}

	tc.do(http.MethodPost, paidPath, store.PaymentInput{PaidAmount: 40000, PaidOn: "2026-12-01", Method: store.PaymentMethodTransfer, AccountLast5: " 54321 "}, http.StatusOK, nil)
	tc.do(http.MethodPost, paidPath, store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-02", Method: store.PaymentMethodCash}, http.StatusOK, nil)
	var paid store.PaymentMilestone
	tc.do(http.MethodPost, paidPath, store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-03"}, http.StatusOK, &paid)

	want := []struct {
		method store.PaymentMethod
		last5  string
	}{{store.PaymentMethodTransfer, "54321"}, {store.PaymentMethodCash, ""}, {store.PaymentMethodUnrecorded, ""}}
	if len(paid.Payments) != len(want) {
		t.Fatalf("payments = %+v", paid.Payments)
	}
	for i, payment := range paid.Payments {
		if payment.Method != want[i].method || payment.AccountLast5 != want[i].last5 {
			t.Fatalf("payment %d = %+v, want %+v", i, payment, want[i])
		}
	}

	var linked store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/receipt-link", milestone.ID), nil, http.StatusOK, &linked)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+linked.ShareToken, nil, http.StatusOK, &view)
	if view.Payment == nil || len(view.Payment.Payments) != 3 || view.Payment.Payments[0].Method != store.PaymentMethodTransfer || view.Payment.Payments[0].AccountLast5 != "54321" {
		t.Fatalf("receipt view payments = %+v", view.Payment)
	}

	report := tc.monthlyReport("2026-12")
	if len(report.Collections) != 3 || report.Collections[0].Method != store.PaymentMethodTransfer || report.Collections[0].AccountLast5 != "54321" ||
		report.Collections[1].Method != store.PaymentMethodCash {
		t.Fatalf("collections = %+v", report.Collections)
	}
}

func TestRecordingTransferReportDefaultsToTransfer(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	_, milestones := tc.requestedMilestoneFor("林小姐", 30000)
	client := tc.anonymous()
	var view shareView
	today := tc.clock.In(domain.Taipei).Format(time.DateOnly)
	client.do(http.MethodPost, "/api/share/"+milestones[0].ShareToken+"/transfer", transferInput(30000, today, "11111"), http.StatusCreated, &view)
	report := view.Payment.TransferReports[0]

	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID),
		store.PaymentInput{PaidAmount: 30000, PaidOn: today, Method: store.PaymentMethodCash, AccountLast5: "11111"}, http.StatusBadRequest, nil)
	var recorded store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID),
		store.PaymentInput{PaidAmount: 30000, PaidOn: today}, http.StatusOK, &recorded)
	if len(recorded.Payments) != 1 || recorded.Payments[0].Method != store.PaymentMethodTransfer || recorded.Payments[0].AccountLast5 != "" {
		t.Fatalf("recorded payments = %+v", recorded.Payments)
	}
}
