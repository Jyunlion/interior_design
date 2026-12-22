package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestTwoContractsWithTheSameInstallmentNameStayApart(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.creditedDraft("兩份合約", creditAmount(49000), 700000)
	tc.replaceMilestones(caseID, []store.MilestoneInput{{Name: "簽約", Amount: 195300}, {Name: "工程款尾款", Amount: 455700}}, http.StatusOK)
	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	tc.confirmQuoteLink(sent.ShareToken, http.StatusOK)
	payments := tc.paymentsOf(caseID)
	const building, designing = "工程款（簽約）", "設計費（簽約）"
	if payments.Milestones[0].Label != building || payments.Milestones[1].Label != "工程款尾款" || payments.DesignFees[0].Label != designing {
		t.Fatalf("labels = %q %q %q", payments.Milestones[0].Label, payments.Milestones[1].Label, payments.DesignFees[0].Label)
	}

	construction := tc.requestPayment(payments.Milestones[0].ID)
	design := tc.requestPayment(payments.DesignFees[0].ID)
	bill, designBill := tc.shareView(construction.ShareToken), tc.shareView(design.ShareToken)
	if bill.Payment.Label != building || bill.OtherDue.Lines[0].Name != designing || bill.Installments.DesignCredit != 49000 {
		t.Fatalf("construction bill = %q beside %+v, installments %+v", bill.Payment.Label, bill.OtherDue, bill.Installments)
	}
	if designBill.Payment.Label != designing || designBill.OtherDue.Lines[0].Name != building || designBill.Installments.DesignCredit != 0 {
		t.Fatalf("design bill = %q beside %+v, installments %+v", designBill.Payment.Label, designBill.OtherDue, designBill.Installments)
	}
	progress := tc.progressView(caseID).Progress
	if money := progress.Money; money.Construction.Lines[0].Label != building || money.DesignFees.Lines[0].Label != designing {
		t.Fatalf("overview = %+v", money)
	}
	var todos []string
	for _, todo := range progress.Todos {
		todos = append(todos, todo.Label)
	}
	if !slices.Contains(todos, building) || !slices.Contains(todos, designing) {
		t.Fatalf("client to-dos = %q", todos)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+design.ShareToken+"/transfer", store.TransferReportInput{Amount: 1000, TransferredOn: "2026-12-01"}, http.StatusCreated, nil)
	tc.wantInAll([]string{building, designing}, "/api/receivables", "/api/cash-flow", calendarPath(tc.calendarFeedToken(http.MethodPost)))
	tc.wantInAll([]string{designing}, "/api/activity")
	for _, id := range []int64{construction.ID, design.ID} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", id), store.PaymentInput{PaidAmount: 10000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	}
	tc.wantInAll([]string{building, designing}, "/api/ledger.csv?month=2026-12", "/api/reports/monthly?month=2026-12", "/api/uninvoiced-payments", "/api/reports/year-end?year=2026")
}

func (tc *testClient) wantInAll(names []string, paths ...string) {
	tc.t.Helper()
	for _, path := range paths {
		body := tc.rawGet(path)
		for _, name := range names {
			if !strings.Contains(body, name) {
				tc.t.Errorf("%s does not say %s: %s", path, name, body)
			}
		}
	}
}
