package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) uninvoiced(query string) []store.UninvoicedPayment {
	var payments []store.UninvoicedPayment
	tc.do(http.MethodGet, "/api/uninvoiced-payments"+query, nil, http.StatusOK, &payments)
	return payments
}

func TestUninvoicedPaymentsListOldestFirstUntilNumberFilled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	if got := tc.uninvoiced(""); len(got) != 0 {
		t.Fatalf("empty uninvoiced = %+v", got)
	}
	chen := tc.newCase("陳宅")
	lin := tc.newCase("林宅")
	chenMilestones := tc.setMilestones(chen, 60000, 40000)
	linMilestone := tc.setMilestones(lin, 50000)[0]
	paid := func(id int64, input store.PaymentInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", id), input, http.StatusOK, nil)
	}
	paid(chenMilestones[0].ID, store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-03", Method: store.PaymentMethodTransfer, AccountLast5: "54321"})
	paid(linMilestone.ID, store.PaymentInput{PaidAmount: 50000, PaidOn: "2026-11-20", ReceiptNo: "AB-12345678"})
	paid(chenMilestones[0].ID, store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-11-28", Method: store.PaymentMethodCash})
	paid(chenMilestones[1].ID, store.PaymentInput{PaidAmount: 40000, PaidOn: "2026-12-05", ReceiptNo: "  "})

	all := tc.uninvoiced("")
	if len(all) != 3 {
		t.Fatalf("uninvoiced = %+v, want 3 without the invoiced payment", all)
	}
	wantDays := []string{"2026-11-28", "2026-12-03", "2026-12-05"}
	for i, payment := range all {
		if payment.PaidOn != wantDays[i] || payment.CaseName != "陳宅" || payment.CaseID != chen {
			t.Fatalf("uninvoiced[%d] = %+v, want 陳宅 on %s", i, payment, wantDays[i])
		}
	}
	if all[1].Amount != 30000 || all[1].Method != store.PaymentMethodTransfer || all[1].AccountLast5 != "54321" || all[1].Name != chenMilestones[0].Name || all[1].Kind != store.MilestoneConstruction {
		t.Fatalf("uninvoiced[1] = %+v", all[1])
	}

	if december := tc.uninvoiced("?month=2026-12"); len(december) != 2 || december[0].PaidOn != "2026-12-03" {
		t.Fatalf("december = %+v", december)
	}
	if november := tc.uninvoiced("?month=2026-11"); len(november) != 1 || november[0].PaidOn != "2026-11-28" {
		t.Fatalf("november = %+v", november)
	}
	tc.do(http.MethodGet, "/api/uninvoiced-payments?month=2026-13", nil, http.StatusBadRequest, nil)

	first := all[0]
	tc.do(http.MethodPut, fmt.Sprintf("/api/payment-records/%d", first.PaymentID), store.PaymentRecordUpdateInput{
		Method: first.Method, AccountLast5: first.AccountLast5, ReceiptNo: " CD-87654321 ",
	}, http.StatusOK, nil)
	left := tc.uninvoiced("")
	if len(left) != 2 || left[0].PaymentID == first.PaymentID {
		t.Fatalf("after filling = %+v", left)
	}
	if rows := tc.ledgerRows("2026-11"); !strings.Contains(fmt.Sprint(rows), "CD-87654321") {
		t.Fatalf("ledger rows = %v, want filled invoice number", rows)
	}

	tc.anonymous().do(http.MethodGet, "/api/uninvoiced-payments", nil, http.StatusUnauthorized, nil)
}

func TestIssuesInvoicesSettingStaysWithDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var studio store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &studio)
	if studio.IssuesInvoices {
		t.Fatalf("issues invoices defaults on")
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{IssuesInvoices: true, TargetMarginPercent: 20}, http.StatusOK, &studio)
	if !studio.IssuesInvoices || !studio.IsEmpty() {
		t.Fatalf("saved = %+v, want the toggle on and the profile still empty", studio)
	}
	var reloaded store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &reloaded)
	if !reloaded.IssuesInvoices {
		t.Fatalf("reloaded = %+v", reloaded)
	}

	caseID := tc.caseWithConfirmedQuote(100000)
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計", IssuesInvoices: true}, http.StatusOK, nil)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Studio == nil || view.Studio.IssuesInvoices || view.Studio.Name != "木與光設計" {
		t.Fatalf("share studio = %+v, want the invoice setting hidden", view.Studio)
	}
}
