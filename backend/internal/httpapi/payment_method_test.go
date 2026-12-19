package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestPaymentMethodIsRecordedPerPayment(t *testing.T) {
	t.Parallel()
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
	t.Parallel()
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

func TestPaymentRecordMethodCanBeCorrected(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳宅", "clientName": "陳先生"}, http.StatusCreated, &home)
	milestone := tc.setMilestones(home.ID, 100000)[0]
	paidPath := fmt.Sprintf("/api/payments/%d/paid", milestone.ID)
	tc.do(http.MethodPost, paidPath, store.PaymentInput{PaidAmount: 40000, PaidOn: "2026-12-01", ReceiptNo: "AB-1"}, http.StatusOK, nil)
	var paid store.PaymentMilestone
	tc.do(http.MethodPost, paidPath, store.PaymentInput{PaidAmount: 60000, PaidOn: "2026-12-02", Method: store.PaymentMethodCash, ReceiptNo: "AB-2"}, http.StatusOK, &paid)
	first, last := paid.Payments[0], paid.Payments[1]

	firstPath := fmt.Sprintf("/api/payment-records/%d", first.ID)
	rejected := []store.PaymentRecordUpdateInput{
		{Method: "credit"},
		{Method: store.PaymentMethodCash, AccountLast5: "12345"},
		{Method: store.PaymentMethodTransfer, AccountLast5: "1234"},
		{Method: store.PaymentMethodTransfer, ReceiptNo: strings.Repeat("號", 31)},
	}
	for _, input := range rejected {
		tc.do(http.MethodPut, firstPath, input, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, "/api/payment-records/999999", store.PaymentRecordUpdateInput{}, http.StatusNotFound, nil)
	tc.do(http.MethodPut, firstPath, map[string]any{"method": "cash", "paidAmount": 1}, http.StatusBadRequest, nil)

	var corrected store.PaymentMilestone
	tc.do(http.MethodPut, firstPath, store.PaymentRecordUpdateInput{Method: store.PaymentMethodTransfer, AccountLast5: " 54321 ", ReceiptNo: " AB-1a "}, http.StatusOK, &corrected)
	if got := corrected.Payments[0]; got.Method != store.PaymentMethodTransfer || got.AccountLast5 != "54321" || got.ReceiptNo != "AB-1a" ||
		got.Amount != 40000 || got.PaidOn != "2026-12-01" {
		t.Fatalf("corrected first payment = %+v", got)
	}
	if corrected.ReceiptNo != "AB-2" || corrected.PaidAmount != 100000 || corrected.Status != domain.PaymentPaid {
		t.Fatalf("milestone after correcting an earlier payment = %+v", corrected)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/payment-records/%d", last.ID), store.PaymentRecordUpdateInput{Method: store.PaymentMethodCheck, ReceiptNo: "AB-9"}, http.StatusOK, &corrected)
	if got := corrected.Payments[1]; got.Method != store.PaymentMethodCheck || got.ReceiptNo != "AB-9" || corrected.ReceiptNo != "AB-9" {
		t.Fatalf("corrected latest payment = %+v, milestone receipt %q", got, corrected.ReceiptNo)
	}

	report := tc.monthlyReport("2026-12")
	wantTotals := []store.MethodTotal{{Method: store.PaymentMethodTransfer, Amount: 40000, Count: 1}, {Method: store.PaymentMethodCheck, Amount: 60000, Count: 1}}
	if !reflect.DeepEqual(report.ReceivedByMethod, wantTotals) {
		t.Fatalf("report totals by method = %+v", report.ReceivedByMethod)
	}
}

func TestCollectedThisMonthIsSplitByMethod(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳宅", "clientName": "陳先生"}, http.StatusCreated, &home)
	milestones := tc.setMilestones(home.ID, 30000, 20000, 10000)
	today := tc.clock.In(domain.Taipei).Format(time.DateOnly)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 30000, PaidOn: today}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[1].ID), store.PaymentInput{PaidAmount: 20000, PaidOn: today, Method: store.PaymentMethodCash}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[2].ID), store.PaymentInput{PaidAmount: 10000, PaidOn: today, Method: store.PaymentMethodCash}, http.StatusOK, nil)

	overview := tc.receivables()
	want := []store.MethodTotal{{Method: store.PaymentMethodCash, Amount: 30000, Count: 2}, {Method: store.PaymentMethodUnrecorded, Amount: 30000, Count: 1}}
	if !reflect.DeepEqual(overview.CollectedByMethod, want) {
		t.Fatalf("collected by method = %+v", overview.CollectedByMethod)
	}
	if overview.Collections[0].Method != store.PaymentMethodCash {
		t.Fatalf("collections = %+v", overview.Collections)
	}
}
