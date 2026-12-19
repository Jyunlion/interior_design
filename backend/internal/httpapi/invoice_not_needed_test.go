package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) setInvoiceNotNeeded(payment store.MilestonePayment, notNeeded bool) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payment-records/%d", payment.ID), store.PaymentRecordUpdateInput{
		Method: payment.Method, AccountLast5: payment.AccountLast5, ReceiptNo: payment.ReceiptNo, InvoiceNotNeeded: notNeeded,
	}, http.StatusOK, &milestone)
	return milestone
}

func TestInvoiceNotNeededLeavesUninvoicedListAndCanBeUndone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	milestones := tc.setMilestones(caseID, 60000, 40000)
	advance := tc.recordPayment(milestones[0].ID, 20000, "2026-12-02", "")
	tc.recordPayment(milestones[0].ID, 40000, "2026-12-03", "AB-12345678")
	tc.recordPayment(milestones[1].ID, 15000, "2026-12-04", "")
	tc.recordPayment(milestones[1].ID, 5000, "2026-11-30", "")

	marked := tc.setInvoiceNotNeeded(advance.Payments[0], true)
	if !marked.Payments[0].InvoiceNotNeeded || marked.Payments[1].InvoiceNotNeeded {
		t.Fatalf("payments after marking = %+v", marked.Payments)
	}
	left := tc.uninvoiced("")
	if len(left) != 2 || left[0].PaymentID == advance.Payments[0].ID || left[1].PaymentID == advance.Payments[0].ID {
		t.Fatalf("uninvoiced = %+v, want the marked payment gone", left)
	}

	report := tc.monthlyReport("2026-12")
	if report.UninvoicedCount != 1 || report.UninvoicedTotal != 15000 {
		t.Fatalf("report uninvoiced = %d / %d, want 1 / 15000", report.UninvoicedCount, report.UninvoicedTotal)
	}

	statuses := map[string]string{}
	for _, row := range tc.ledgerRows("2026-12") {
		if row[1] == "收入" {
			statuses[row[6]] = row[len(row)-1]
		}
	}
	if fmt.Sprint(statuses) != fmt.Sprint(map[string]string{"20000": "不用開", "40000": "已開", "15000": "未開"}) {
		t.Fatalf("ledger invoice statuses = %v", statuses)
	}

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+marked.ShareToken, nil, http.StatusOK, &view)
	if view.Payment == nil || len(view.Payment.Payments) != 2 || view.Payment.Payments[0].InvoiceNotNeeded {
		t.Fatalf("share payment = %+v, want the invoice mark hidden from the client", view.Payment)
	}
	if body := tc.anonymous().rawGet("/api/share/" + marked.ShareToken); strings.Contains(body, "invoiceNotNeeded") {
		t.Fatalf("share view leaks invoiceNotNeeded: %s", body)
	}

	undone := tc.setInvoiceNotNeeded(marked.Payments[0], false)
	if undone.Payments[0].InvoiceNotNeeded {
		t.Fatalf("payment after undo = %+v", undone.Payments[0])
	}
	if back := tc.uninvoiced("?month=2026-12"); len(back) != 2 || back[0].PaymentID != advance.Payments[0].ID {
		t.Fatalf("uninvoiced after undo = %+v", back)
	}
	if report := tc.monthlyReport("2026-12"); report.UninvoicedCount != 2 || report.UninvoicedTotal != 35000 {
		t.Fatalf("report after undo = %d / %d", report.UninvoicedCount, report.UninvoicedTotal)
	}
}
